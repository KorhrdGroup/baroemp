import { activityEventLogger } from "@/lib/activity/event-logger";
import { getResumeRepository } from "@/lib/repositories";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { fetchAllPages } from "@/lib/data/postgrest-paging";
import type { ActivityEvent } from "@/types";

/** 영업 담당자가 바로 연락할 수 있도록, 사람 + 근거 + 시점만 담는다. 이력서 원문은 절대 담지 않는다. */
export interface ResumeSalesLead {
  userId: string;
  name?: string;
  email?: string;
  phone?: string;
  /** 이 리스트에 뽑힌 근거 (예: "AI 점검 62점", "완성도 40%") */
  reason: string;
  /** 근거가 된 활동 시각 */
  occurredAt: string;
  resumeTitle?: string;
  desiredJobTitle?: string;
}

export interface ResumeSalesLeads {
  /** ① AI 점검 점수가 낮은 회원 - 첨삭·컨설팅 제안 대상 */
  lowScore: ResumeSalesLead[];
  /** ② 이력서를 내보낸 회원 - 곧 지원함, 면접·기업추천 제안 적기 */
  exported: ResumeSalesLead[];
  /** ③ 작성하다 멈춘 회원 - 이탈 방지 연락 대상 */
  stalled: ResumeSalesLead[];
}

type MemberProfile = { name?: string; email?: string; phone?: string };

/**
 * 일반 회원(USER · 테스트 아님)만 id → 이름 · 연락처. 한 번에 너무 긴 주소가 되지 않게 나눠 동시에 읽는다.
 * 서버 키가 없으면(로컬 mock) null.
 */
async function loadMemberProfiles(ids: string[]): Promise<Map<string, MemberProfile> | null> {
  const client = createAdminSupabaseClient();
  if (!client) return null;
  const out = new Map<string, MemberProfile>();
  const CHUNK = 200;
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));
  const results = await Promise.all(
    chunks.map((chunk) =>
      client.from("profiles").select("id,name,email,phone").in("id", chunk).eq("role", "USER").eq("is_test", false),
    ),
  );
  for (const { data, error } of results) {
    if (error) throw new Error(`이력서 영업 대상 회원 조회 실패: ${error.message}`);
    for (const r of (data ?? []) as { id: string; name: string | null; email: string | null; phone: string | null }[]) {
      out.set(r.id, { name: r.name ?? undefined, email: r.email ?? undefined, phone: r.phone ?? undefined });
    }
  }
  return out;
}

/** 영업 대상 판단에 쓰는 이력서 필드만. */
type SalesResume = {
  userId: string;
  isPrimary: boolean;
  title: string;
  desiredJobTitle?: string;
  completeness: number;
  updatedAt: string;
};

/**
 * 이력서 전부(필요한 열만). 저장소 findAll 은 PostgREST 1000행에서 잘리므로 서버 키가 있으면 직접 나눠 읽는다.
 * 서버 키가 없으면(로컬 mock) 저장소를 그대로 쓴다.
 */
async function loadResumesForSales(): Promise<SalesResume[]> {
  const client = createAdminSupabaseClient();
  if (!client) return getResumeRepository().findAll({});
  const rows = await fetchAllPages<{
    user_id: string;
    is_primary: boolean | null;
    title: string | null;
    desired_job_title: string | null;
    completeness: number | null;
    updated_at: string;
  }>("resumeSalesLeads.resumes", (from, to) =>
    client
      .from("resumes")
      .select("id,user_id,is_primary,title,desired_job_title,completeness,updated_at")
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.map((r) => ({
    userId: String(r.user_id),
    isPrimary: Boolean(r.is_primary),
    title: String(r.title ?? ""),
    desiredJobTitle: r.desired_job_title ?? undefined,
    completeness: Number(r.completeness ?? 0),
    updatedAt: String(r.updated_at),
  }));
}

/** ①② 근거가 되는 이벤트 종류. 이것만 DB 에서 골라 끝까지 읽는다. */
const SALES_EVENT_TYPES = ["resume_ai_reviewed", "cover_letter_ai_reviewed", "resume_exported"];

/** 이 점수 미만이면 첨삭 도움이 필요하다고 본다. */
const LOW_SCORE_THRESHOLD = 70;
/** 완성도가 이 값 미만이면 "작성하다 멈춤"으로 본다. */
const STALLED_COMPLETENESS = 70;
/** 마지막 수정 후 이 기간이 지나면 멈춘 것으로 본다. */
const STALLED_DAYS = 3;
const LIST_LIMIT = 20;

function toNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * 이력서·자소서 활동에서 영업이 바로 쓸 수 있는 대상자 3종을 뽑는다.
 *
 * 우선순위는 "지금 연락하면 반응할 확률" 순이다.
 * ① 점수가 낮게 나온 사람(도움이 필요하다고 스스로 확인함)
 * ② 이력서를 내려받은 사람(지원 직전)
 * ③ 쓰다 만 사람(이탈 직전)
 */
export async function getResumeSalesLeads(): Promise<ResumeSalesLeads> {
  // 예전에는 최근 이벤트 3000건을 올려 걸렀는데 PostgREST 가 1000행에서 잘라, 그 밖의 점수 · 내보내기 기록은
  // 영업 대상에서 조용히 빠졌다(12-09 점검). 이제 필요한 종류의 회원 기록만 기간 제한 없이 끝까지 읽는다.
  const [events, resumes] = await Promise.all([
    activityEventLogger.findEvents({ eventTypes: SALES_EVENT_TYPES, membersOnly: true }),
    loadResumesForSales(),
  ]);

  const resumesByUser = new Map<string, SalesResume[]>();
  for (const r of resumes) {
    const list = resumesByUser.get(r.userId) ?? [];
    list.push(r);
    resumesByUser.set(r.userId, list);
  }

  function primaryResume(userId: string) {
    const list = resumesByUser.get(userId) ?? [];
    return list.find((r) => r.isPrimary) ?? list[0];
  }

  type Hit = { userId: string; reason: string; occurredAt: string };
  const withUser = (e: ActivityEvent): e is ActivityEvent & { userId: string } => Boolean(e.userId);

  // ① AI 점검 점수가 낮은 회원 - 점수는 이벤트 metadata.score 에 저장돼 있다.
  const lowScoreHits: Hit[] = events
    .filter(withUser)
    .filter((e) => e.eventType === "resume_ai_reviewed" || e.eventType === "cover_letter_ai_reviewed")
    .map((e) => ({ e, score: toNumber(e.metadata?.score) }))
    .filter((x): x is { e: ActivityEvent & { userId: string }; score: number } =>
      x.score !== undefined && x.score < LOW_SCORE_THRESHOLD,
    )
    .map(({ e, score }) => ({ userId: e.userId, reason: `AI 점검 ${score}점`, occurredAt: e.occurredAt }));

  // ② 이력서를 내보낸 회원
  const exportedHits: Hit[] = events
    .filter(withUser)
    .filter((e) => e.eventType === "resume_exported")
    .map((e) => ({ userId: e.userId, reason: "이력서 내보내기", occurredAt: e.occurredAt }));

  // ③ 작성하다 멈춘 회원 - 완성도가 낮은데 최근 수정이 없는 이력서
  const staleBefore = new Date(Date.now() - STALLED_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const stalledHits: Hit[] = resumes
    .filter((r) => r.completeness < STALLED_COMPLETENESS && r.updatedAt < staleBefore)
    .map((r) => ({ userId: r.userId, reason: `완성도 ${r.completeness}%`, occurredAt: r.updatedAt }));

  // ①②③에 걸린 회원만 이름 · 연락처를 읽는다(회원 목록 100명 한도에 걸리지 않게).
  // 일반 회원(USER)이면서 테스트 표시가 없는 사람만 남긴다 → 테스트 · 직원 계정과 지워진 회원은 빠진다.
  const candidateIds = [...new Set([...lowScoreHits, ...exportedHits, ...stalledHits].map((h) => h.userId))];
  const profileById = await loadMemberProfiles(candidateIds);

  function toLead(h: Hit): ResumeSalesLead {
    const profile = profileById?.get(h.userId);
    const resume = primaryResume(h.userId);
    return {
      userId: h.userId,
      name: profile?.name,
      email: profile?.email,
      phone: profile?.phone,
      reason: h.reason,
      occurredAt: h.occurredAt,
      resumeTitle: resume?.title,
      desiredJobTitle: resume?.desiredJobTitle,
    };
  }

  /** 회원당 가장 최근 1건만 남긴다 (같은 사람이 목록을 채우지 않도록). 회원이 아닌 사람은 먼저 뺀다. */
  function dedupeByUser(hits: Hit[]): ResumeSalesLead[] {
    const byUser = new Map<string, Hit>();
    for (const h of hits) {
      // 서버 키가 없는 환경(로컬 mock)에서는 회원 표를 못 읽으므로 거르지 않는다.
      if (profileById && !profileById.has(h.userId)) continue;
      const prev = byUser.get(h.userId);
      if (!prev || prev.occurredAt < h.occurredAt) byUser.set(h.userId, h);
    }
    return [...byUser.values()]
      .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1))
      .slice(0, LIST_LIMIT)
      .map(toLead);
  }

  return {
    lowScore: dedupeByUser(lowScoreHits),
    exported: dedupeByUser(exportedHits),
    stalled: dedupeByUser(stalledHits),
  };
}
