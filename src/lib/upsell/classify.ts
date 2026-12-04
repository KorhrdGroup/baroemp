/*
  업셀링 분류 규칙(순수 함수). 관리자 > 업셀링 분류(src/services/upsell-segments.service.ts)가 쓴다.
  근거: AI 직업진단 필수 2문항(교육 의향 · 취업 시기, 0086) + 최근 진단 1순위 직업의 필요 자격 vs 보유 자격.
*/

import { isPreferredQualification } from "@/lib/qualification";

export type UpsellSegment = "course_now" | "course_short" | "job_now" | "nurture" | "unknown";

export const UPSELL_SEGMENTS: { key: UpsellSegment; label: string; offer: string; tone: string }[] = [
  { key: "course_now", label: "과정 상담 우선", offer: "자격 · 교육 과정 상담 바로 연락", tone: "bg-rose-50 text-rose-700" },
  { key: "course_short", label: "단기 과정 추천", offer: "짧은 과정 · 국비 과정 안내", tone: "bg-amber-50 text-amber-700" },
  { key: "job_now", label: "공고만 연결", offer: "맞춤 공고 · 채용 연결(교육 제안 안 함)", tone: "bg-emerald-50 text-emerald-700" },
  { key: "nurture", label: "천천히 관리", offer: "알림 · 콘텐츠로 관계 유지", tone: "bg-blue-50 text-blue-700" },
  { key: "unknown", label: "분류 전", offer: "직업진단(필수 문항) 권유", tone: "bg-slate-100 text-slate-600" },
];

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
}

const SOON = new Set(["immediately", "within_1_month", "within_3_months"]);
const NOW = new Set(["immediately", "within_1_month"]);
const LATER = new Set(["within_6_months", "undecided"]);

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

export function classifyUpsell(r: UpsellRow): UpsellMember {
  const { training, estimated } = intentOf(r);
  const held = names(r.held_qualifications);
  // 우대 자격("(우대)")은 없어도 지원할 수 있어 빼고, 필수 자격만 센다.
  const missing = names(r.required_qualifications)
    .filter((q) => !isPreferredQualification(q))
    .filter((q) => !holds(held, q));
  const timing = r.desired_start_timing ?? undefined;
  const soon = Boolean(timing && SOON.has(timing));
  const now = Boolean(timing && NOW.has(timing));
  const later = Boolean(timing && LATER.has(timing));

  let segment: UpsellSegment;
  let reason: string;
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
  } else if (training === "high" && !later) {
    segment = "course_now";
    reason = missing.length ? `교육 의향 높음 · 필요한 자격 ${missing.length}개 없음` : "교육받아서라도 원하는 일을 하려 함";
  } else if (training === "short" && soon && missing.length > 0) {
    segment = "course_now";
    reason = `곧 취업 희망 · 필요한 자격 ${missing.length}개 없음`;
  } else if (training === "high" || training === "short") {
    segment = "course_short";
    reason =
      training === "high"
        ? "교육 의향 높음 · 취업은 천천히"
        : missing.length
          ? `짧은 교육 가능 · 필요한 자격 ${missing.length}개 없음`
          : "짧은 교육 가능";
  } else if (now) {
    // 이사님 요청 8번: 곧 취업 + 교육 의향 없음은 교육을 권하지 않고 공고만 연결한다.
    // (여기부터 training 은 직접 답한 "none" 뿐이다 — 답 없음 · 추정은 위에서 "분류 전"으로 빠졌다.)
    segment = "job_now";
    reason = "교육 없이 바로 취업 희망";
  } else if (later) {
    segment = "nurture";
    reason = timing === "undecided" ? "취업 시기 미정" : "6개월 안 취업 희망";
  } else {
    segment = "job_now";
    reason = "교육 의향 낮음";
  }

  return {
    id: r.id,
    name: r.name?.trim() || "(이름 없음)",
    segment,
    reason,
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

