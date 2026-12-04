import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { labelAgeGroup, labelEmploymentStatus, labelRegion } from "@/lib/labels";
import type { AgeGroup, EmploymentStatus, Region } from "@/types";
import { kstDate } from "@/lib/utils/kst-time";
import type { PostgrestError } from "@supabase/supabase-js";
import { computeSalesPriority, SALES_ACTION_EVENTS, SALES_ACTION_LABELS, type SalesAction } from "@/lib/leads/sales-priority";
import { CONSULTATION_STATUS_LABELS, isConsultationStatus } from "@/lib/consultation/constants";

/**
 * 영업 리드 뷰 (어드민 전용).
 * 회원의 진단 데이터(직업진단 추천·지원금 진단 답변·보유 자격)를 영업 관점 한 줄로 합친다.
 * 외부(한평생오피스)로 보내지 않고 바로취업 어드민에서 직접 조회하는 용도다.
 */
export interface SalesLeadRow {
  userId: string;
  name: string;
  phone?: string;
  joinedAt: string;
  marketingConsent: boolean;
  ageLabel?: string;
  regionLabel?: string;
  employmentLabel?: string;
  /** 직업진단 1위 직업명 (점수) — 엑셀 · 통계용 한 줄 */
  topOccupation?: string;
  /** 같은 1위 직업을 이름 · 점수로 나눈 것(화면용) */
  topOccupationName?: string;
  topOccupationScore?: number;
  /** 영업 제안 과정 = 1위 직업의 필요 자격 중 미보유 자격 */
  proposedCourse?: string;
  /** 1위 직업의 필요 자격 전부("(우대)" 표시 뺀 이름) */
  requiredQualifications: string[];
  /** 그중 아직 없는 자격 (영업 대상 판단용) */
  missingQualifications: string[];
  insurance?: "yes" | "no" | "unknown";
  incomeBand?: "low" | "middle" | "high" | "unknown";
  trainingWillingness?: number;
  /** 영업 태그: 훈련의향높음 / 고용보험없음 / 국민취업지원후보 등 */
  tags: string[];
  /**
   * 전달 등급. 1이 가장 먼저 컨택할 리드다. 규칙은 src/lib/leads/sales-priority.ts.
   * 지원금 진단을 안 했어도 직업진단 · 행동 · 보유 자격으로 매기고, 지원금 진단 답이 있으면 더한다(이사님 요청 4번).
   */
  priority: 1 | 2 | 3;
  /** 첫 통화에서 꺼낼 상담 각도. 등급 판정 근거를 영업 멘트 형태로 풀어둔다. */
  salesAngle?: string;
  /** 등급 근거(짧은 말 여러 개) */
  priorityReasons: string[];
  /** 최근 90일 행동(과정 조회 · 찜 · 지원 클릭 · 상담 신청) */
  actions: string[];
  /** 회원이 직접 낸 상담 신청 중 아직 끝나지 않은 가장 오래된 것(이사님 요청 2번 "상담 리드") */
  openConsultation?: { requestedAt: string; status: string; statusLabel: string; topic: string };
}

export const PRIORITY_LABELS: Record<SalesLeadRow["priority"], string> = {
  1: "1순위",
  2: "2순위",
  3: "일반",
};

const INSURANCE_LABELS = { yes: "있음", no: "없음", unknown: "모름" } as const;
const INCOME_LABELS = { low: "낮음", middle: "보통", high: "높음", unknown: "모름" } as const;

export function labelInsurance(v?: SalesLeadRow["insurance"]): string {
  return v ? INSURANCE_LABELS[v] : "-";
}
export function labelIncomeBand(v?: SalesLeadRow["incomeBand"]): string {
  return v ? INCOME_LABELS[v] : "-";
}

/**
 * 영업 리드 화면 · 엑셀 · 통계 > 영업 표가 모두 같은 범위를 본다:
 * 최근 가입 회원 이만큼 + 그 밖이라도 처리 중인 상담 신청이 있는 회원.
 */
export const SALES_LEADS_LIMIT = 1000;

const PAGE_SIZE = 1000; // 서버 한 번 조회 최대 줄 수
const MAX_PAGES = 50;

/**
 * 서버 조회는 한 번에 1,000줄까지만 온다. 진단 결과처럼 사람당 여러 줄인 표는
 * 회원이 100명만 넘어도 잘리므로 끝까지 나눠 받는다. 순서는 id 로 고정해 페이지가 겹치지 않게 한다.
 * 조회가 실패하면 던진다. 일부만 받은 채 계속하면 1·2순위가 조용히 3순위로 떨어져
 * "영업 대상 0명"처럼 보이기 때문이다(부르는 화면이 "못 불러왔다"로 보여 준다).
 */
async function fetchAllPages<T>(
  context: string,
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await page(i * PAGE_SIZE, (i + 1) * PAGE_SIZE - 1);
    if (error) {
      console.error(`[sales-leads] ${context} 조회 실패`, error);
      throw new Error(`${context} 조회 실패: ${error.message}`);
    }
    out.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return out;
  }
  console.error(`[sales-leads] ${context}: ${MAX_PAGES * PAGE_SIZE}줄 상한에 걸려 뒷부분을 못 읽었습니다`);
  return out;
}

type CareerRow = { user_id: string; age_group: string | null; preferred_region: string | null; employment_status: string | null };
// 이 표에는 created_at 이 없다(예전에 created_at 으로 읽어 조회가 늘 실패 → 고용보험 · 소득 · 훈련의향이 비어 1·2순위가 안 나왔다).
type SupportRow = { user_id: string; answers: Record<string, unknown> | null; status: string | null; updated_at: string };
type MatchRow = { user_id: string; target_id: string; score: number };
type QualRow = { user_id: string; qualifications: { name: string } | { name: string }[] | null };
type CareerIntentRow = CareerRow & { training_intent: string | null };
type EventRow = { user_id: string; event_type: string; entity_type: string | null; entity_id: string | null; occurred_at: string };
/** 찜 해제. 찜했다가 지운 것은 "찜" 행동으로 치지 않는다. */
const UNBOOKMARK_EVENTS: Record<string, true> = { job_unbookmarked: true, support_unbookmarked: true };
type ConsultRow = { user_id: string; status: string; topic: string; created_at: string };
type ProfileRow = { id: string; name: string | null; phone: string | null; created_at: string; marketing_consent: boolean | null; role: string; is_test: boolean };

/** 등급에 쓰는 행동은 최근 이만큼만 본다. */
const ACTION_WINDOW_DAYS = 90;
/** 아직 처리 중인 상담 신청(상담 리드 탭에 남는 것) */
const OPEN_CONSULT_STATUSES = ["new", "contacted", "scheduled"];
const PROFILE_COLUMNS = "id, name, phone, created_at, marketing_consent, role, is_test";

export async function getSalesLeads(limit = SALES_LEADS_LIMIT): Promise<SalesLeadRow[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) return [];

  const actionSince = new Date(Date.now() - ACTION_WINDOW_DAYS * 86_400_000).toISOString();
  const [profilesRes, careerRows, supportRows, matchRows, occRes, qualRows, eventRows, consultRows] = await Promise.all([
    // 관리자 · 테스트 계정은 DB 에서 미리 뺀다. 서버는 한 번에 1,000줄까지만 주므로 limit*2 로 넉넉히 받아 거르는 방식은 1,000명을 넘으면 깎인다.
    admin
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("role", "USER")
      .eq("is_test", false)
      .order("created_at", { ascending: false })
      .limit(Math.min(limit, PAGE_SIZE)),
    fetchAllPages<CareerIntentRow>("취업 정보", (from, to) =>
      admin
        .from("career_profiles")
        .select("user_id, age_group, preferred_region, employment_status, training_intent")
        .order("id")
        .range(from, to),
    ),
    fetchAllPages<SupportRow>("지원금 진단", (from, to) =>
      admin.from("support_assessment_sessions").select("user_id, answers, status, updated_at").not("user_id", "is", null).order("id").range(from, to),
    ),
    fetchAllPages<MatchRow>("직업 추천", (from, to) =>
      admin
        .from("match_results")
        .select("user_id, target_id, score")
        .eq("target_type", "occupation")
        .not("user_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    admin.from("occupations").select("id, name, required_qualifications").eq("status", "published"),
    // 보유 자격 이름은 qualifications 표에 있다. (예전에는 없는 칸 name 을 읽어 늘 빈 목록이었다)
    fetchAllPages<QualRow>("보유 자격", (from, to) =>
      admin.from("user_qualifications").select("user_id, qualifications(name)").eq("status", "held").order("id").range(from, to),
    ),
    fetchAllPages<EventRow>("최근 행동", (from, to) =>
      admin
        .from("activity_events")
        .select("user_id, event_type, entity_type, entity_id, occurred_at")
        .in("event_type", [...Object.keys(SALES_ACTION_EVENTS), ...Object.keys(UNBOOKMARK_EVENTS)])
        .not("user_id", "is", null)
        .gte("occurred_at", actionSince)
        .order("id")
        .range(from, to),
    ),
    // 회원이 낸 상담 신청(비회원 신청은 관리자 > 상담 신청에서 본다). 장난 · 취소는 뺀다.
    fetchAllPages<ConsultRow>("상담 신청", (from, to) =>
      admin
        .from("consultation_requests")
        .select("user_id, status, topic, created_at")
        .not("user_id", "is", null)
        .not("status", "in", "(spam,cancelled)")
        .order("id")
        .range(from, to),
    ),
  ]);

  if (profilesRes.error) throw new Error(`회원 조회 실패: ${profilesRes.error.message}`);
  if (occRes.error) throw new Error(`직업 조회 실패: ${occRes.error.message}`);

  const careers = new Map(careerRows.map((c) => [c.user_id, c]));
  const actionsByUser = new Map<string, Set<SalesAction>>();
  const addAction = (userId: string, a: SalesAction) => {
    const set = actionsByUser.get(userId) ?? new Set<SalesAction>();
    set.add(a);
    actionsByUser.set(userId, set);
  };
  // 찜은 일어난 순서대로 더하고 빼서, 기간 끝에 아직 찜해 둔 것이 있을 때만 센다.
  const bookmarked = new Map<string, Set<string>>();
  for (const e of [...eventRows].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))) {
    const key = `${e.entity_type ?? e.event_type.split("_")[0]}:${e.entity_id ?? ""}`;
    if (UNBOOKMARK_EVENTS[e.event_type]) {
      bookmarked.get(e.user_id)?.delete(key);
      continue;
    }
    const a = SALES_ACTION_EVENTS[e.event_type];
    if (a === "bookmark") {
      const set = bookmarked.get(e.user_id) ?? new Set<string>();
      set.add(key);
      bookmarked.set(e.user_id, set);
    } else if (a) {
      addAction(e.user_id, a);
    }
  }
  for (const [userId, set] of bookmarked) if (set.size > 0) addAction(userId, "bookmark");

  // 상담 신청: 처리 중이거나 최근 90일 안에 낸 것만 행동으로 친다(오래전에 끝난 상담으로 계속 1순위에 남지 않게).
  // 처리 중인 것 중 가장 오래된 신청을 "상담 리드"에 보인다.
  const openConsultByUser = new Map<string, ConsultRow>();
  for (const c of consultRows) {
    const open = OPEN_CONSULT_STATUSES.includes(c.status);
    if (open || c.created_at >= actionSince) addAction(c.user_id, "consult");
    if (!open) continue;
    // 아직 아무도 연락 안 한 "새 신청"이 있으면 그중 가장 오래된 것을, 없으면 처리 중인 것 중 가장 오래된 것을 보인다
    // (연락이 끝난 옛 신청이 새 신청을 가리지 않게).
    const prev = openConsultByUser.get(c.user_id);
    const isNew = c.status === "new";
    const prevNew = prev?.status === "new";
    if (!prev || (isNew && !prevNew) || (isNew === prevNew && c.created_at < prev.created_at)) openConsultByUser.set(c.user_id, c);
  }

  // 최근 가입 1,000명 밖이라도 상담 신청한 회원은 명단에 넣는다(상담 리드 탭에서 빠지면 안 된다).
  const profiles = (profilesRes.data ?? []) as ProfileRow[];
  const seen = new Set(profiles.map((p) => p.id));
  const extraIds = [...openConsultByUser.keys()].filter((id) => !seen.has(id));
  for (let i = 0; i < extraIds.length; i += 200) {
    const { data, error } = await admin
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .in("id", extraIds.slice(i, i + 200))
      .eq("role", "USER")
      .eq("is_test", false);
    if (error) throw new Error(`상담 신청 회원 조회 실패: ${error.message}`);
    profiles.push(...((data ?? []) as ProfileRow[]));
  }

  const occById = new Map((occRes.data ?? []).map((o) => [o.id as string, o]));
  const heldByUser = new Map<string, string[]>();
  for (const q of qualRows) {
    const joined = Array.isArray(q.qualifications) ? q.qualifications : q.qualifications ? [q.qualifications] : [];
    const list = heldByUser.get(q.user_id) ?? [];
    for (const qual of joined) if (qual?.name) list.push(qual.name);
    heldByUser.set(q.user_id, list);
  }
  // 사용자별 지원금 진단 답변. 끝낸 진단을 먼저 쓴다. 끝낸 뒤 새 진단을 시작만 해도 답이 덜 찬 쪽이 쓰여 2순위에서 빠지는 일을 막는다.
  const supportByUser = new Map<string, { answers: Record<string, unknown>; at: string; done: boolean }>();
  for (const row of supportRows) {
    const prev = supportByUser.get(row.user_id);
    const done = row.status === "completed";
    const better = !prev || (done && !prev.done) || (done === prev.done && row.updated_at > prev.at);
    if (better) supportByUser.set(row.user_id, { answers: row.answers ?? {}, at: row.updated_at, done });
  }
  // 사용자별 최고점 직업 추천
  const topOccByUser = new Map<string, { targetId: string; score: number }>();
  for (const m of matchRows) {
    const prev = topOccByUser.get(m.user_id);
    if (!prev || Number(m.score) > prev.score) topOccByUser.set(m.user_id, { targetId: m.target_id, score: Number(m.score) });
  }

  const rows: SalesLeadRow[] = [];
  for (const p of profiles) {
    if (p.role !== "USER" || p.is_test) continue; // 관리자 · 테스트 계정 제외
    const career = careers.get(p.id as string);
    const support = supportByUser.get(p.id as string)?.answers;
    const top = topOccByUser.get(p.id as string);
    const occ = top ? occById.get(top.targetId) : undefined;
    const held = heldByUser.get(p.id as string) ?? [];

    const requiredQuals = ((occ?.required_qualifications as string[]) ?? []).map((q) => q.replace(/\(우대\)/g, "").trim()).filter(Boolean);
    const missingQuals = requiredQuals.filter((rq) => !held.some((h) => rq.includes(h) || h.includes(rq)));

    const insurance = support?.employmentInsuranceHistory as SalesLeadRow["insurance"] | undefined;
    const incomeBand = support?.incomeBand as SalesLeadRow["incomeBand"] | undefined;
    const trainingWillingness =
      typeof support?.trainingWillingness === "number" ? (support.trainingWillingness as number) : undefined;

    const actions = actionsByUser.get(p.id) ?? new Set<SalesAction>();
    const consult = openConsultByUser.get(p.id);

    const tags: string[] = [];
    if ((trainingWillingness ?? 0) >= 4) tags.push("훈련의향 높음");
    if (insurance === "no") tags.push("고용보험 없음");
    if (insurance === "no" && incomeBand === "low") tags.push("국민취업지원 Ⅰ유형 후보");
    if (missingQuals.length > 0 && occ) tags.push("자격 취득 제안 가능");
    if (p.marketing_consent) tags.push("마케팅 동의");

    if (career?.training_intent === "high" && !tags.includes("훈련의향 높음")) tags.push("훈련의향 높음");
    if (actions.has("consult")) tags.push("상담 신청");

    const graded = computeSalesPriority({
      occupationName: occ?.name as string | undefined,
      missingQualifications: missingQuals,
      trainingIntent: career?.training_intent,
      supportTrainingWillingness: trainingWillingness,
      insurance,
      incomeBand,
      actions,
    });

    rows.push({
      userId: String(p.id),
      name: String(p.name ?? "이름 미입력"),
      phone: (p.phone as string) ?? undefined,
      joinedAt: kstDate(String(p.created_at)),
      marketingConsent: Boolean(p.marketing_consent),
      ageLabel: career?.age_group ? labelAgeGroup(career.age_group as AgeGroup) : undefined,
      regionLabel: career?.preferred_region ? labelRegion(career.preferred_region as Region) : undefined,
      employmentLabel: career?.employment_status ? labelEmploymentStatus(career.employment_status as EmploymentStatus) : undefined,
      topOccupation: occ ? `${occ.name} (${top!.score}점)` : undefined,
      topOccupationName: occ?.name,
      topOccupationScore: occ ? top!.score : undefined,
      proposedCourse: missingQuals[0],
      requiredQualifications: requiredQuals,
      missingQualifications: missingQuals,
      insurance,
      incomeBand,
      trainingWillingness,
      tags,
      priority: graded.priority,
      salesAngle: graded.salesAngle,
      priorityReasons: graded.reasons,
      actions: (["consult", "apply", "bookmark", "content_view"] as const).filter((a) => actions.has(a)).map((a) => SALES_ACTION_LABELS[a]),
      openConsultation: consult
        ? {
            requestedAt: consult.created_at,
            status: consult.status,
            statusLabel: isConsultationStatus(consult.status) ? CONSULTATION_STATUS_LABELS[consult.status] : consult.status,
            topic: consult.topic,
          }
        : undefined,
    });
  }

  // 영업 우선순위: 전달 등급 → 태그 많은 순 → 최근 가입 순
  return rows.sort(
    (a, b) => a.priority - b.priority || b.tags.length - a.tags.length || (a.joinedAt < b.joinedAt ? 1 : -1),
  );
}
