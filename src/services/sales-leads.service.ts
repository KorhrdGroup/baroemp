import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { labelAgeGroup, labelEmploymentStatus, labelRegion } from "@/lib/labels";
import type { AgeGroup, EmploymentStatus, Region } from "@/types";
import { kstDate } from "@/lib/utils/kst-time";
import type { PostgrestError } from "@supabase/supabase-js";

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
   * 전달 등급. 1이 가장 먼저 컨택할 리드다.
   * 1순위: 훈련의향 4점 이상 + 자격 필수 직업이 1위 + 해당 자격 미보유 → "자격증 따면 취업" 스토리 완성
   * 2순위: 고용보험 없음 + 소득 낮음 → 국민취업지원 Ⅰ유형 안내로 시작 (내일배움카드로 교육비 부담 해소)
   * 3: 그 외 일반 리드
   */
  priority: 1 | 2 | 3;
  /** 첫 통화에서 꺼낼 상담 각도. 등급 판정 근거를 영업 멘트 형태로 풀어둔다. */
  salesAngle?: string;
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

/** 영업 리드 화면 · 엑셀 · 통계 > 영업 표가 모두 같은 범위(최근 가입 회원 이만큼)를 본다. */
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

export async function getSalesLeads(limit = SALES_LEADS_LIMIT): Promise<SalesLeadRow[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) return [];

  const [profilesRes, careerRows, supportRows, matchRows, occRes, qualRows] = await Promise.all([
    // 관리자 계정은 DB 에서 미리 뺀다. 서버는 한 번에 1,000줄까지만 주므로 limit*2 로 넉넉히 받아 거르는 방식은 1,000명을 넘으면 깎인다.
    admin
      .from("profiles")
      .select("id, name, phone, created_at, marketing_consent, role")
      .eq("role", "USER")
      .order("created_at", { ascending: false })
      .limit(Math.min(limit, PAGE_SIZE)),
    fetchAllPages<CareerRow>("취업 정보", (from, to) =>
      admin.from("career_profiles").select("user_id, age_group, preferred_region, employment_status").order("id").range(from, to),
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
  ]);

  if (profilesRes.error) throw new Error(`회원 조회 실패: ${profilesRes.error.message}`);
  if (occRes.error) throw new Error(`직업 조회 실패: ${occRes.error.message}`);

  const careers = new Map(careerRows.map((c) => [c.user_id, c]));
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
  for (const p of profilesRes.data ?? []) {
    if (p.role !== "USER") continue; // 관리자 계정 제외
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

    const tags: string[] = [];
    if ((trainingWillingness ?? 0) >= 4) tags.push("훈련의향 높음");
    if (insurance === "no") tags.push("고용보험 없음");
    if (insurance === "no" && incomeBand === "low") tags.push("국민취업지원 Ⅰ유형 후보");
    if (missingQuals.length > 0 && occ) tags.push("자격 취득 제안 가능");
    if (p.marketing_consent) tags.push("마케팅 동의");

    // 전달 등급. 두 조건을 다 만족하면 자격 스토리(1순위)로 열고 국취Ⅰ은 교육비 해소 멘트로 붙인다.
    const qualStory = (trainingWillingness ?? 0) >= 4 && Boolean(occ) && missingQuals.length > 0;
    const kuaCandidate = insurance === "no" && incomeBand === "low";
    let priority: SalesLeadRow["priority"] = 3;
    let salesAngle: string | undefined;
    if (qualStory) {
      priority = 1;
      salesAngle = `${missingQuals[0]} 취득 → ${occ!.name} 취업 제안`;
      if (kuaCandidate) salesAngle += " (교육비는 국취Ⅰ·내일배움카드로 해소)";
    } else if (kuaCandidate) {
      priority = 2;
      salesAngle = "국민취업지원 Ⅰ유형 안내로 시작, 내일배움카드로 교육비 부담 해소";
    }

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
      priority,
      salesAngle,
    });
    if (rows.length >= limit) break;
  }

  // 영업 우선순위: 전달 등급 → 태그 많은 순 → 최근 가입 순
  return rows.sort(
    (a, b) => a.priority - b.priority || b.tags.length - a.tags.length || (a.joinedAt < b.joinedAt ? 1 : -1),
  );
}
