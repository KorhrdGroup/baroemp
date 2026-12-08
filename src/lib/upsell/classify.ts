/*
  업셀링 분류 규칙(순수 함수). 관리자 > 업셀링 분류(src/services/upsell-segments.service.ts)가 쓴다.
  2026-12-04 이사님 요청 6번: 묶음을 "상품 기준"으로 —
    [등록한 상품마다 "○○ 대상"] / 공고만 연결 / 해당 없음 / 분류 전
  근거: AI 직업진단 필수 문항(교육 의향 · 취업 시기, 0086) + 최근 진단 1순위 직업 + 보유 자격 + 학력,
        상품 조건은 관리자 > 권할 상품(src/lib/products/match.ts — 영업 리드 · 회원 상세와 같은 함수).
*/

import { isPreferredQualification } from "@/lib/qualification";
import { matchProducts, type SalesProduct } from "@/lib/products/match";

/** "product:<상품 id>" · 공고만 연결 · 해당 없음 · 분류 전 */
export type UpsellSegment = `product:${string}` | "job_now" | "none" | "unknown";

export interface UpsellSegmentInfo {
  key: UpsellSegment;
  label: string;
  offer: string;
}

/** 묶음 목록: 상품(권하는 순서대로) → 공고만 연결 → 해당 없음 → 분류 전 */
export function upsellSegments(products: SalesProduct[]): UpsellSegmentInfo[] {
  return [
    ...[...products]
      .filter((p) => p.active)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map((p) => ({
        key: `product:${p.id}` as const,
        label: `${p.name} 대상`,
        offer: p.requiresExistingStudent ? `${p.name} 안내 · 기존 수강생(오피스 연동 뒤 채워짐)` : `${p.name} 과정 상담`,
      })),
    { key: "job_now", label: "공고만 연결", offer: "맞춤 공고 · 채용 연결(교육 제안 안 함)" },
    { key: "none", label: "해당 없음", offer: "등록한 상품과 맞지 않음 · 상품 추가 검토" },
    { key: "unknown", label: "분류 전", offer: "직업진단(필수 문항) 권유" },
  ];
}

export type TrainingIntent = "high" | "short" | "none";

export const TRAINING_LABELS: Record<TrainingIntent, string> = {
  high: "교육받아서라도",
  short: "짧은 교육은 가능",
  none: "교육 없이 바로",
};

export interface UpsellMember {
  id: string;
  name: string;
  segment: UpsellSegment;
  /** 분류 이유 한 줄. */
  reason: string;
  /** 권할 상품 이름(상품 묶음일 때) */
  productName?: string;
  /** 확인이 필요한 점(학력 정보 없음 등) */
  cautions: string[];
  training?: TrainingIntent;
  /** 필수 문항 답이 없어 성향 점수로 추정했는지. */
  trainingEstimated: boolean;
  startTiming?: string;
  topOccupation?: string;
  topScore?: number;
  missingQualifications: string[];
  heldQualifications: string[];
  consulted: boolean;
  assessedAt?: string;
  joinedAt: string;
}

export interface UpsellRow {
  id: string;
  name: string | null;
  created_at: string;
  last_active_at: string | null;
  training_intent: string | null;
  education_willingness: boolean | null;
  desired_start_timing: string | null;
  assessed_at: string | null;
  top_occupation: string | null;
  top_score: number | null;
  required_qualifications: unknown;
  held_qualifications: unknown;
  education_score: number | null;
  consulted: boolean;
  /** career_profiles.education_level(서비스가 따로 붙인다) */
  education_level?: string | null;
}

function names(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out = value
    .map((v) => (typeof v === "string" ? v : v && typeof v === "object" && "name" in v ? String((v as { name: unknown }).name) : ""))
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(out)];
}

/** 채점 엔진(occupation-matcher)과 같은 기준: 이름 일부만 겹쳐도 보유로 본다. "요양보호사" ↔ "요양보호사 1급". */
function holds(held: string[], required: string): boolean {
  return held.some((h) => required.includes(h) || h.includes(required));
}

function intentOf(r: UpsellRow): { training?: TrainingIntent; estimated: boolean } {
  if (r.training_intent === "high" || r.training_intent === "short" || r.training_intent === "none") {
    return { training: r.training_intent, estimated: false };
  }
  // 필수 문항 전 진단: 교육/자격 준비 의향 성향 점수(0~100)로 추정.
  if (r.education_score != null) {
    if (r.education_score >= 70) return { training: "high", estimated: true };
    if (r.education_score >= 40) return { training: "short", estimated: true };
    return { training: "none", estimated: true };
  }
  // 온보딩의 "직업훈련 · 교육 과정 참여 의향"에 "예"라고 답한 경우만 쓴다.
  // (건너뛰면 false 로 저장돼 "아니오"와 구분되지 않으므로 false 는 근거로 쓰지 않는다.)
  if (r.education_willingness === true) return { training: "short", estimated: true };
  return { estimated: false };
}

export function classifyUpsell(r: UpsellRow, products: SalesProduct[]): UpsellMember {
  const { training, estimated } = intentOf(r);
  const held = names(r.held_qualifications);
  // 우대 자격("(우대)")은 없어도 지원할 수 있어 빼고, 필수 자격만 센다.
  const missing = names(r.required_qualifications)
    .filter((q) => !isPreferredQualification(q))
    .filter((q) => !holds(held, q));
  const timing = r.desired_start_timing ?? undefined;

  let segment: UpsellSegment;
  let reason: string;
  let productName: string | undefined;
  let cautions: string[] = [];
  if (!r.assessed_at && (estimated || !training)) {
    // 진단을 안 받았으면 취업 시기 · 가입 때 교육 참여 답이 있어도 "직업진단 전"으로 센다.
    segment = "unknown";
    reason = "직업진단 전";
  } else if (estimated || !training) {
    // 이사님 요청 7번: 교육 의향을 직접 답하지 않은 회원(성향 점수로 추정했거나 아예 정보가 없음)은
    // 묶음에 넣지 않고 "분류 전"으로. 추정으로 교육 상담을 걸거나, 답한 적 없는데 "공고만 연결"로
    // 교육 제안을 막으면 헛걸음이 된다 → 필수 문항부터 받게 한다.
    segment = "unknown";
    reason = !training
      ? "교육 의향 답 없음"
      : r.education_score != null
        ? `교육 의향 답 없음 · 성향으로는 "${TRAINING_LABELS[training]}"`
        : "교육 의향 답 없음 · 가입 때 교육 참여 \"예\"";
  } else if (training === "none") {
    // 이사님 요청 8번: 교육 의향 없음은 교육을 권하지 않고 공고만 연결한다(취업 시기와 상관없이).
    segment = "job_now";
    reason = "교육 없이 바로 취업 희망";
  } else {
    const [match] = matchProducts(
      {
        topOccupation: r.top_occupation ?? undefined,
        topScore: r.top_score ?? undefined,
        heldQualifications: held,
        educationLevel: r.education_level,
        trainingIntent: training,
      },
      products,
    );
    if (match) {
      segment = `product:${match.product.id}`;
      productName = match.product.name;
      reason = match.reasons.join(", ");
      cautions = match.cautions;
    } else {
      segment = "none";
      reason = r.top_occupation ? `${r.top_occupation} — 맞는 등록 상품 없음` : "1순위 추천 직업 없음";
      if (missing.length) reason += ` · 필요 자격 ${missing.join(", ")}`;
    }
  }

  return {
    id: r.id,
    name: r.name?.trim() || "(이름 없음)",
    segment,
    reason,
    productName,
    cautions,
    training,
    trainingEstimated: estimated,
    startTiming: timing,
    topOccupation: r.top_occupation ?? undefined,
    topScore: r.top_score ?? undefined,
    missingQualifications: missing,
    heldQualifications: held,
    consulted: r.consulted,
    assessedAt: r.assessed_at ?? undefined,
    joinedAt: r.created_at,
  };
}
