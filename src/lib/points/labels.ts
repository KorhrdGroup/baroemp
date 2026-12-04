/**
 * 포인트 이름표 — 화면 · 알림 · 관리자 화면에 나오는 포인트 이름은 여기 한 곳에서만 고친다(이사님 요청 22번).
 * 예: "교육포인트" → "바로포인트" 로 바꾸려면 POINT_NAME 한 줄만 바꾸면 된다.
 * 서버 · 화면(client) 어디서나 불러 쓸 수 있게 다른 파일을 불러오지 않는 순수 상수만 둔다.
 * (DB 에 저장된 적립 사유 이름표 point_rules.label 은 이름이 들어 있지 않아 그대로 둔다.)
 */

/** 포인트 이름. */
export const POINT_NAME = "교육포인트";

/**
 * 이름 뒤에 붙는 조사를 받침에 맞춰 고른다. 이름이 바뀌어도 "적립금을 · 교육포인트를"처럼 자연스럽게.
 * withJosa("교육포인트", "을/를") → "교육포인트를"
 */
export function withJosa(word: string, pair: "을/를" | "은/는" | "이/가"): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasBatchim = code >= 0 && code <= 11171 && code % 28 !== 0;
  const [withB, withoutB] = pair.split("/");
  return `${word}${hasBatchim ? withB : withoutB}`;
}

/** "교육포인트를" */
export const POINT_NAME_OBJ = withJosa(POINT_NAME, "을/를");
/** "교육포인트는" */
export const POINT_NAME_TOPIC = withJosa(POINT_NAME, "은/는");
/** "교육포인트가" */
export const POINT_NAME_SUBJ = withJosa(POINT_NAME, "이/가");

/** 금액 뒤에 붙는 단위. 1P = 1원. */
export const POINT_UNIT = "P";

/** 마이페이지 메뉴 · 화면 제목. */
export const MY_POINT_TITLE = `내 ${POINT_NAME}`;

/** 12345 → "12,345P" */
export function formatPoints(amount: number): string {
  return `${amount.toLocaleString("ko-KR")}${POINT_UNIT}`;
}

/** 관리자가 직접 넣고 뺀 줄의 사유 코드(point_ledger.reason). DB 0107 과 같은 값. */
export const ADMIN_POINT_REASONS = {
  grant: "admin_grant",
  deduct: "admin_deduct",
} as const;

/** 관리자 지급 · 차감 줄을 회원 화면에서 보여 줄 이름(관리자가 적은 사유는 회원에게 보이지 않는다). */
export const ADMIN_POINT_LABELS: Record<string, string> = {
  admin_grant: `${POINT_NAME} 지급`,
  admin_deduct: `${POINT_NAME} 차감`,
};
