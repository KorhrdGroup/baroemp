/*
  영업 리드 전달 등급(1순위 / 2순위 / 일반) 규칙. 순수 함수라 테스트로 고정한다(sales-priority.test.ts).
  2026-12-04 이사님 요청 4번: 지원금 진단을 안 해도 등급이 나오게.
   - 직업진단 결과(1위 직업의 필수 자격 중 없는 것 · 필수 문항 "교육 의향")
   - 행동(과정 조회 · 찜 · 지원 클릭 · 상담 신청)
   - 보유 자격
  으로 먼저 매기고, 지원금 진단 답(훈련의향 · 고용보험 · 소득)이 있으면 더한다.
  학력은 아직 받는 화면이 없어(career_profiles.education_level 이 모두 비어 있음) 쓰지 않는다.
*/

export type SalesAction = "content_view" | "bookmark" | "apply" | "consult";

export const SALES_ACTION_LABELS: Record<SalesAction, string> = {
  content_view: "과정 조회",
  bookmark: "찜",
  apply: "지원 클릭",
  consult: "상담 신청",
};

/** activity_events.event_type → 영업에서 보는 행동. 여기에 없는 이벤트는 등급에 쓰지 않는다. */
export const SALES_ACTION_EVENTS: Record<string, SalesAction> = {
  // 2026-12 현재 교육 과정 상세 화면이 없어 content_viewed 는 쌓이지 않는다(과정 화면이 생기면 자동으로 반영).
  // 공고 · 지원금 상세 조회(job_detail_viewed · support_viewed)는 너무 흔해 등급에 넣지 않았다.
  content_viewed: "content_view",
  job_bookmarked: "bookmark",
  support_bookmarked: "bookmark",
  content_interest_added: "bookmark",
  job_apply_clicked: "apply",
  support_apply_clicked: "apply",
  job_application_reported: "apply",
};

export interface SalesPriorityInput {
  /** 1위 직업명(직업진단 결과가 없으면 undefined) */
  occupationName?: string;
  /** 1위 직업의 필수 자격 중 아직 없는 것 */
  missingQualifications: string[];
  /** 직업진단 필수 문항 "교육 의향"(career_profiles.training_intent) */
  trainingIntent?: string | null;
  /** 지원금 진단 "훈련 의향" 1~5점 */
  supportTrainingWillingness?: number;
  insurance?: "yes" | "no" | "unknown";
  incomeBand?: "low" | "middle" | "high" | "unknown";
  /** 최근 행동(상담 신청 포함) */
  actions: ReadonlySet<SalesAction>;
}

export interface SalesPriorityResult {
  priority: 1 | 2 | 3;
  /** 첫 통화에서 꺼낼 말 */
  salesAngle?: string;
  /** 등급 근거(짧은 말 여러 개). 화면 · 엑셀에 그대로 보인다. */
  reasons: string[];
}

type Intent = "high" | "short" | "none" | undefined;

/**
 * 교육 의향: 지원금 진단 훈련의향(4점 이상 높음 · 3점 짧게 · 2점 이하 없음)과 직업진단 답 중 높은 쪽.
 * 단, 직업진단에서 "교육 없이 바로 취업"(none)을 직접 고른 회원은 그 답을 따른다 — 권할 상품 · 업셀링이
 * "공고만 연결"로 보는 회원에게 등급만 자격 취득을 제안하면 영업 안내가 서로 반대가 된다(이사님 요청 8번).
 */
function intentOf(input: SalesPriorityInput): { intent: Intent; source?: string } {
  const tw = input.supportTrainingWillingness;
  const fromSupport: Intent = tw == null ? undefined : tw >= 4 ? "high" : tw === 3 ? "short" : "none";
  const ti = input.trainingIntent;
  const fromCareer: Intent = ti === "high" || ti === "short" || ti === "none" ? ti : undefined;
  if (fromCareer === "none") return { intent: "none", source: "직업진단" };
  const rank = (i: Intent) => (i === "high" ? 3 : i === "short" ? 2 : i === "none" ? 1 : 0);
  if (rank(fromCareer) >= rank(fromSupport) && fromCareer) return { intent: fromCareer, source: "직업진단" };
  if (fromSupport) return { intent: fromSupport, source: "지원금 진단" };
  return { intent: undefined };
}

export function computeSalesPriority(input: SalesPriorityInput): SalesPriorityResult {
  const { intent, source } = intentOf(input);
  const missing = input.missingQualifications;
  const qualGap = Boolean(input.occupationName) && missing.length > 0;
  const consult = input.actions.has("consult");
  // 상담 신청은 따로 센다(행동 수에는 과정 조회 · 찜 · 지원만).
  const behaviors = (["content_view", "bookmark", "apply"] as const).filter((a) => input.actions.has(a));
  const kua = input.insurance === "no" && input.incomeBand === "low";

  const reasons: string[] = [];
  if (qualGap) reasons.push(`${missing[0]} 없음`);
  if (intent === "high") reasons.push(`교육 의향 높음(${source})`);
  else if (intent === "short") reasons.push(`짧은 교육 가능(${source})`);
  else if (intent === "none") reasons.push(`교육 의향 없음(${source})`);
  if (consult) reasons.push("상담 신청");
  for (const a of behaviors) reasons.push(SALES_ACTION_LABELS[a]);
  if (kua) reasons.push("고용보험 없음 · 소득 낮음");

  // 1순위: 필수 자격이 없고, 교육받을 마음이 확실하거나(높음) 직접 움직였다(상담 신청 · 행동 2가지 이상 · 짧은 교육 + 행동).
  //   단, 교육 의향 "없음"이라고 직접 답한 회원은 행동만으로 1순위에 올리지 않는다(이사님 요청 8번과 같은 기준).
  const strongMove = consult || behaviors.length >= 2 || (intent === "short" && behaviors.length >= 1);
  if (qualGap && (intent === "high" || (intent !== "none" && strongMove))) {
    let salesAngle = `${missing[0]} 취득 → ${input.occupationName} 취업 제안`;
    if (kua) salesAngle += " (교육비는 국취Ⅰ·내일배움카드로 해소)";
    return { priority: 1, salesAngle, reasons };
  }

  // 2순위: 국민취업지원 Ⅰ유형 후보, 또는 필수 자격이 없고 관심을 조금 보였거나, 자격과 상관없이 직접 움직인 회원.
  if (kua) {
    // 교육 없이 바로 취업을 고른 회원에게는 교육비 이야기를 빼고 취업 지원만 안내한다.
    const salesAngle =
      intent === "none" ? "국민취업지원 Ⅰ유형 안내로 시작(구직촉진수당 · 취업 알선)" : "국민취업지원 Ⅰ유형 안내로 시작, 내일배움카드로 교육비 부담 해소";
    return { priority: 2, salesAngle, reasons };
  }
  if (qualGap && intent !== "none" && (intent === "short" || behaviors.length >= 1)) {
    return { priority: 2, salesAngle: `${missing[0]} 과정 안내로 시작`, reasons };
  }
  if (consult || behaviors.length >= 2) {
    return { priority: 2, salesAngle: consult ? "상담 신청 내용 확인부터" : intent === "none" ? "관심 보인 공고 중심으로 연락" : "관심 보인 공고 · 과정 중심으로 연락", reasons };
  }

  return { priority: 3, reasons };
}
