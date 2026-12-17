import { getSupportProvider, isUsingMockSupportProvider, PublicServiceSupportProvider } from "@/features/support/providers";
import type { NormalizedSupportProgram } from "@/features/support/providers";
import { normalizedSupportToSupportInput } from "@/features/support/providers/to-support-input";
import { applySupportEnrichment } from "@/features/support/providers/apply-enrichment";
import { getSupportProgramRepository, getSupportProgramRuleRepository, getSupportSyncRunRepository } from "@/lib/repositories";
import { CAREER_RELEVANCE_THRESHOLD, computeCareerRelevance, deriveSupportCategory } from "@/lib/support/career-relevance";
import { invalidateSupportMatchCatalog } from "./support-match-catalog.service";
import { saveErrorReason, staleBlockReason, staleCutoff, SUPPORT_SYNC_PAGE_LIMIT, type SupportSyncCarry } from "@/lib/sync/support-sync-chain";
import type { SupportSyncRunStatus, SupportSyncSummary } from "@/types";

export interface SyncSupportProgramsOptions {
  /** 1회 Sync에서 순회할 최대 페이지 수 (대량 수집을 한 번에 무리하게 하지 않기 위한 안전장치). */
  maxPages?: number;
  pageSize?: number;
  triggeredBy?: string;
  /** 크론에서 나눠 달릴 때: 이 쪽부터, 앞에서 넘겨받은 값으로, 이 시각(ms)이 지나면 다음 쪽을 시작하지 않고 summary.next 로 넘긴다 */
  startPage?: number;
  carry?: SupportSyncCarry;
  deadlineAt?: number;
}

/**
 * List row(rawPayload)의 "수정일시"를 비교해 신규/변경 여부를 판단한다.
 * 실 API가 이 필드를 제공하지 않는 경우(Mock 등)에는 항상 "변경 없음"으로 간주해 불필요한 보강 호출을 막는다.
 */
function hasChangedSinceLastSync(existingRawPayload: Record<string, unknown> | undefined, nextRawPayload: Record<string, unknown>): boolean {
  const prevModified = existingRawPayload?.["수정일시"];
  const nextModified = nextRawPayload["수정일시"];
  if (prevModified === undefined && nextModified === undefined) return false;
  return prevModified !== nextModified;
}

/** 시간 상한(deadlineAt) 뒤에도 하던 쪽을 이만큼은 더 본다. 그 뒤 제도 한 건이 최악 40초 남짓 더 걸려도 300초 안이다 */
const PAGE_OVERTIME_MS = 40_000;

/** 이전 Sync에서 저장해둔 serviceDetail/supportConditions 원본 스냅샷 마커만 골라 이어붙인다. */
function pickEnrichmentMarkers(rawPayload: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!rawPayload) return {};
  const picked: Record<string, unknown> = {};
  if (rawPayload.__serviceDetail !== undefined) picked.__serviceDetail = rawPayload.__serviceDetail;
  if (rawPayload.__supportConditions !== undefined) picked.__supportConditions = rawPayload.__supportConditions;
  return picked;
}

/**
 * Support Sync Service: 외부 Provider -> Normalize -> career-relevance 계산 -> support_programs DB Upsert.
 *
 * STEP 5.5에서 추가된 부분:
 * 1. 모든 Provider(mock 포함) 공통으로 career_relevance_score/reasons를 계산해 채운다.
 *    ("바로취업에 적합한 지원제도" 여부는 검색/진단에서만 필터링하고, 원본은 삭제하지 않는다.)
 * 2. PublicServiceSupportProvider의 경우, "관련도 임계값 이상 + 신규/변경"인 데이터에만
 *    serviceDetail/supportConditions 보강 호출을 수행한다(API 일일 호출 한도가 있어 전체 1만여 건에
 *    매번 Detail/Conditions를 호출하면 한도를 초과할 수 있기 때문 — 완료보고 5번 참고).
 * 3. supportConditions에서 확인된 신청 가능 연령(JA0110/JA0111)만 targetAgeMin/targetAgeMax에 반영한다.
 *    (기존 Eligibility Rule Engine의 base-field 판정 경로를 그대로 재사용하기 위해 별도 Rule을 만들지 않음.)
 * 4. (12-09) 저장 직전 applySupportEnrichment 로 대상 연령대 · 지역 · 관련 직종 · 태그 · 신청 시작/마감을
 *    원문 규칙(src/lib/support/support-enrichment.ts)으로 채운다. 이미 들어 있는 행은
 *    scripts/backfill-support-enrichment.ts 로 같은 규칙을 다시 계산한다.
 */
export async function syncSupportProgramsFromProvider(options: SyncSupportProgramsOptions = {}): Promise<SupportSyncSummary> {
  const provider = getSupportProvider();
  const providerName = provider.getProviderName();
  const isMock = isUsingMockSupportProvider();
  const startedAt = new Date().toISOString();

  const syncRunRepo = getSupportSyncRunRepository();
  const carry = options.carry;
  // 이어 달리는 중이면 첫 묶음이 만든 기록 한 줄을 계속 쓴다(끝까지 가야 success)
  const run = carry
    ? { id: carry.runId }
    : await syncRunRepo.create({ provider: providerName, startedAt, status: "running", triggeredBy: options.triggeredBy });

  const programRepo = getSupportProgramRepository();
  const ruleRepo = getSupportProgramRuleRepository();
  // gov24 전체 데이터(약 11,000건)를 커버하도록 기본 120페이지(12,000건)로 수집한다.
  const maxPages = options.maxPages ?? Number(process.env.SUPPORT_SYNC_MAX_PAGES ?? 120);
  // Public API는 perPage=100까지 허용됨을 실측 확인(완료보고 참고) - 호출 수를 줄이기 위해 기본값을 크게 잡는다.
  const defaultPageSize = isMock ? 20 : 100;
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? defaultPageSize));
  const canEnrich = provider instanceof PublicServiceSupportProvider;

  let fetchedCount = carry?.fetched ?? 0;
  let newCount = carry?.added ?? 0;
  let updatedCount = carry?.updated ?? 0;
  const duplicateCount = 0;
  let errorCount = carry?.errors ?? 0;
  let relevantCount = 0;
  let enrichedCount = 0;
  const fetchStartedAt = carry?.staleBefore ?? new Date().toISOString();
  const startPage = Math.max(1, options.startPage ?? 1);
  let totalCount = carry?.total ?? 0;
  let reachedEnd = false;

  /** 시간이 다 돼 이 쪽부터 다음 묶음에 넘긴다. 센 값은 기록에도 남긴다(중간에 끊겨도 어디까지 갔는지 보이게) */
  const handOver = async (
    page: number,
    counts: { fetchedCount: number; newCount: number; updatedCount: number; errorCount: number },
  ): Promise<SupportSyncSummary> => {
    if (page > SUPPORT_SYNC_PAGE_LIMIT) throw new Error(`쪽 수 상한(${SUPPORT_SYNC_PAGE_LIMIT})을 넘어 멈춤`);
    await syncRunRepo.update(run.id, counts);
    return {
      provider: providerName,
      ...counts,
      duplicateCount,
      deactivatedCount: 0,
      isMock,
      startedAt,
      completedAt: new Date().toISOString(),
      relevantCount,
      enrichedCount,
      next: {
        page,
        carry: {
          runId: run.id,
          staleBefore: fetchStartedAt,
          fetched: counts.fetchedCount,
          added: counts.newCount,
          updated: counts.updatedCount,
          errors: counts.errorCount,
          total: totalCount,
        },
      },
    };
  };

  try {
    for (let page = startPage; page < startPage + maxPages; page++) {
      if (page > startPage && options.deadlineAt !== undefined && Date.now() >= options.deadlineAt) {
        return await handOver(page, { fetchedCount, newCount, updatedCount, errorCount });
      }
      const atPageStart = { fetchedCount, newCount, updatedCount, errorCount };
      const result = await provider.searchPrograms({ page, pageSize });
      // 다음 쪽이 있다고 해서 불렀는데 빈 응답이면 정부24 쪽 문제다. 예전에는 끝으로 보고 나머지를 다 내렸다
      if (result.programs.length === 0) {
        // 도는 사이 전체가 줄어 마지막 쪽이 없어진 것은 정상 끝
        if (page > 1 && !result.hasMore && (page - 1) * pageSize >= (result.totalCount ?? Infinity)) {
          reachedEnd = true;
          break;
        }
        throw new Error(`${page}쪽이 비어 있음(정부24 응답 이상)`);
      }
      totalCount = Math.max(totalCount, result.totalCount ?? 0);
      fetchedCount += result.programs.length;

      for (const listNormalized of result.programs) {
        // 정부24 가 느려 한 쪽이 길어지면 300초에 잘리기 전에 이 쪽을 통째로 다음 묶음에 넘긴다(저장한 것은 다시 해도 같다)
        if (options.deadlineAt !== undefined && Date.now() >= options.deadlineAt + PAGE_OVERTIME_MS) {
          if (page === startPage) throw new Error(`${page}쪽을 시간 안에 못 끝냄(정부24 응답 지연)`);
          return await handOver(page, atPageStart);
        }
        try {
          const relevance = computeCareerRelevance({
            title: listNormalized.title,
            summary: listNormalized.summary,
            targetDescription: listNormalized.targetDescription,
            description: listNormalized.description,
            eligibilityRaw: listNormalized.eligibilityRaw,
            benefitDescription: listNormalized.benefitDescription,
          });

          let normalized: NormalizedSupportProgram = {
            ...listNormalized,
            category: deriveSupportCategory(listNormalized, listNormalized.regionScope as string | undefined),
            careerRelevanceScore: relevance.score,
            careerRelevanceReasons: relevance.reasons,
          };

          if (relevance.score >= CAREER_RELEVANCE_THRESHOLD) relevantCount++;

          if (canEnrich && relevance.score >= CAREER_RELEVANCE_THRESHOLD) {
            const existing = await programRepo.findByExternalId(providerName, normalized.externalId);
            const isNewRecord = !existing;
            // 바뀌었거나, 지난번에 상세 · 신청 조건을 못 받은 제도면 다시 부른다
            const changed = existing
              ? hasChangedSinceLastSync(existing.rawPayload, normalized.rawPayload) ||
                existing.rawPayload?.__serviceDetail === undefined ||
                existing.rawPayload?.__supportConditions === undefined
              : true;

            if (isNewRecord || changed) {
              const publicProvider = provider as PublicServiceSupportProvider;
              const [detail, conditions] = await Promise.all([
                publicProvider.getProgramDetail(normalized.externalId),
                publicProvider.getProgramConditions(normalized.externalId),
              ]);
              const gotDetail = detail?.rawPayload?.__serviceDetail !== undefined;
              if (!gotDetail && existing) {
                // 상세 호출이 안 됐으면 있던 값을 지킨다. 상세 표시는 남기지 않아 다음 실행이 다시 부른다
                normalized = {
                  ...normalized,
                  sourceUrl: existing.sourceUrl ?? normalized.sourceUrl,
                  requiredDocuments: existing.requiredDocuments ?? normalized.requiredDocuments,
                  applicationMethod: existing.applicationMethod ?? normalized.applicationMethod,
                  contact: existing.contact ?? normalized.contact,
                };
              } else if (detail) {
                normalized = {
                  ...normalized,
                  sourceUrl: detail.sourceUrl ?? normalized.sourceUrl,
                  requiredDocuments: detail.requiredDocuments ?? normalized.requiredDocuments,
                  applicationMethod: detail.applicationMethod ?? normalized.applicationMethod,
                  contact: detail.contact ?? normalized.contact,
                  rawPayload: detail.rawPayload,
                };
              }
              if (conditions) {
                normalized = {
                  ...normalized,
                  targetAgeMin: conditions.ageMin ?? normalized.targetAgeMin,
                  targetAgeMax: conditions.ageMax ?? normalized.targetAgeMax,
                  rawPayload: { ...normalized.rawPayload, __supportConditions: conditions.raw as unknown as Record<string, unknown> },
                };
              } else if (existing) {
                normalized = {
                  ...normalized,
                  targetAgeMin: existing.targetAgeMin ?? normalized.targetAgeMin,
                  targetAgeMax: existing.targetAgeMax ?? normalized.targetAgeMax,
                  ...(existing.rawPayload?.__supportConditions !== undefined
                    ? { rawPayload: { ...normalized.rawPayload, __supportConditions: existing.rawPayload.__supportConditions } }
                    : {}),
                };
              }
              enrichedCount++;
            } else if (existing) {
              // 변경이 없어 Detail/Conditions를 다시 호출하지 않는 경우, 이전에 보강해둔 값(실제 신청URL,
              // 구비서류, 연령조건 등)을 List 전용 값으로 덮어써서 잃어버리지 않도록 그대로 이어붙인다.
              normalized = {
                ...normalized,
                sourceUrl: existing.sourceUrl ?? normalized.sourceUrl,
                requiredDocuments: existing.requiredDocuments ?? normalized.requiredDocuments,
                applicationMethod: existing.applicationMethod ?? normalized.applicationMethod,
                contact: existing.contact ?? normalized.contact,
                targetAgeMin: existing.targetAgeMin ?? normalized.targetAgeMin,
                targetAgeMax: existing.targetAgeMax ?? normalized.targetAgeMax,
                rawPayload: { ...normalized.rawPayload, ...pickEnrichmentMarkers(existing.rawPayload) },
              };
            }
          }

          // 매칭 엔진이 보는 칸(연령대 · 지역 · 직종 · 태그)과 신청 마감을 원문 규칙으로 채운다.
          // 예전에는 이 단계가 없어 1만여 건 모두 빈 배열로 덮어써졌다(12-09 전수조사).
          normalized = applySupportEnrichment(normalized);

          const programInput = normalizedSupportToSupportInput(normalized);
          const { program, isNew } = await programRepo.upsertExternal(programInput);
          if (isNew) newCount++;
          else updatedCount++;

          if (normalized.rules && normalized.rules.length > 0) {
            await ruleRepo.replaceForProgram(
              program.id,
              normalized.rules.map((rule) => ({
                supportProgramId: program.id,
                field: rule.field,
                operator: rule.operator,
                value: rule.value,
                weight: rule.weight,
                isRequired: rule.isRequired,
                ruleType: rule.ruleType ?? "structured",
              })),
            );
          }
        } catch (err) {
          // 개별 지원제도 매핑/저장 실패는 전체 Sync를 중단시키지 않고 계속 진행한다.
          errorCount++;
          if (errorCount <= 20) console.error("[SupportSyncService] 저장 실패", listNormalized.externalId, err instanceof Error ? err.message : err);
          // 목록에는 있었으니 "사라진 제도"로 내려가지 않게 표시해 둔다. 이것도 안 되면 DB 문제이므로 멈춘다
          await programRepo.markSeen(providerName, listNormalized.externalId);
        }
      }

      if (!result.hasMore) {
        reachedEnd = true;
        break;
      }
    }

    const cutoff = staleCutoff(fetchStartedAt);
    // 사라진 제도 내리기는 목록 끝까지 제대로 받았을 때만(일부만 돌리는 시험 · 수동 실행은 건드리지 않는다)
    const blocked = reachedEnd
      ? staleBlockReason({
          fresh: await programRepo.countFresh(providerName, fetchStartedAt),
          total: totalCount,
          stale: await programRepo.countStale(providerName, cutoff),
        })
      : "내리기 보류: 목록 일부만 받음";
    const deactivatedCount = blocked ? 0 : await programRepo.deactivateStale(providerName, cutoff);
    /*
      결과 계산에 쓰는 가벼운 지원금 목록(10분 캐시)을 비운다. 서버 액션 · 크론 라우트에서 부를 때만 실제로 비워지고,
      로컬 스크립트(run-support-full-sync)로 돌리면 Next 밖이라 못 비워 최대 10분 뒤에 반영된다.
    */
    invalidateSupportMatchCatalog();
    const completedAt = new Date().toISOString();
    // 내리기를 막을 일(blocked)과 성공으로 남기지 않을 일은 따로 본다. 저장이 무더기로 실패했으면 그 이유가 먼저다
    const problem = saveErrorReason(errorCount) ?? blocked;
    const status: SupportSyncRunStatus = problem ? "partial" : "success";

    await syncRunRepo.update(run.id, {
      completedAt,
      status,
      fetchedCount,
      newCount,
      updatedCount,
      duplicateCount,
      deactivatedCount,
      errorCount,
      ...(problem ? { errorMessage: problem } : {}),
    });

    return {
      provider: providerName,
      fetchedCount,
      newCount,
      updatedCount,
      duplicateCount,
      deactivatedCount,
      errorCount,
      isMock,
      startedAt,
      completedAt,
      ...(problem ? { errorMessage: problem } : {}),
      relevantCount,
      enrichedCount,
    };
  } catch (err) {
    const completedAt = new Date().toISOString();
    const errorMessage = err instanceof Error ? err.message : String(err);
    await syncRunRepo.update(run.id, {
      completedAt,
      status: "failed",
      fetchedCount,
      newCount,
      updatedCount,
      duplicateCount,
      deactivatedCount: 0,
      errorCount: errorCount + 1,
      errorMessage,
    });

    return {
      provider: providerName,
      fetchedCount,
      newCount,
      updatedCount,
      duplicateCount,
      deactivatedCount: 0,
      errorCount: errorCount + 1,
      isMock,
      startedAt,
      completedAt,
      errorMessage,
      relevantCount,
      enrichedCount,
    };
  }
}
