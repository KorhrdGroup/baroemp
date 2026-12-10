/**
 * 교육포인트 쓰기(사용 신청) 1단계 — 쓰는 곳 · 고를 수 있는 금액 · 문구 · 오류 코드(12/9, 시안 draft/app-home points-use.tsx · variant-b.tsx).
 * 서버 · 화면(client) 어디서나 쓰도록 다른 파일을 불러오지 않는 순수 값 · 계산만 둔다(테스트: use-places.test.ts).
 * DB 함수 request_point_use(0115)에도 같은 쓰는 곳 · 금액이 있다 — 바꿀 때 두 곳을 함께 고친다.
 */

/** 쓰는 단위. 1만P부터, 1만P 단위로 쓴다(12/4 사용자 결정). */
export const USE_UNIT = 10_000;

/**
 * 자격증 발급비 한 번 신청에 고를 수 있는 자격증 수(12/10 사용자). 포인트는 자격증 수와 상관없이 고른 금액 한 번만 쓴다.
 * 같은 값이 DB(0125 request_point_use · point_use_requests_cert_names_check)와 오피스(BARO_POINT_CERT_MAX)에도 있다 — 바꿀 때 세 곳을 함께.
 */
export const MAX_CERT_PICK = 10;

export type UsePlaceId = "cert" | "credit";

export interface UsePlace {
  id: UsePlaceId;
  /** 무엇에 쓰는지 */
  label: string;
  /** 받는 곳(상담하는 기관). 제3자 제공 동의의 "받는 곳" */
  org: string;
  /** 앱 3D 그림 이름(app-art) */
  art: "cert" | "gradcap";
  /** 고를 수 있는 금액(만P, 12/7 시안 값) */
  amounts: number[];
}

/** 확정안 쓰는 곳 두 곳(12/4 · 12/7). */
export const USE_PLACES: readonly UsePlace[] = [
  { id: "cert", label: "자격증 발급비", org: "한평생직업훈련", art: "cert", amounts: [1, 2] },
  { id: "credit", label: "학점은행제 수강료", org: "한평생원격교육원", art: "gradcap", amounts: [1, 3, 5, 7, 10] },
];

export function isUsePlaceId(v: unknown): v is UsePlaceId {
  return v === "cert" || v === "credit";
}

export function findUsePlace(id: string): UsePlace | undefined {
  return USE_PLACES.find((p) => p.id === id);
}

/** 그 쓰는 곳에서 고를 수 있는 금액(P). */
export function allowedAmounts(place: UsePlaceId): number[] {
  return (findUsePlace(place)?.amounts ?? []).map((v) => v * USE_UNIT);
}

export function isAllowedAmount(place: UsePlaceId, amount: unknown): boolean {
  return typeof amount === "number" && Number.isInteger(amount) && allowedAmounts(place).includes(amount);
}

/** 지금 쓸 수 있는 교육포인트(1만P 단위로 내림). */
export function usableAmount(balance: number): number {
  if (!Number.isFinite(balance) || balance <= 0) return 0;
  return Math.floor(balance / USE_UNIT) * USE_UNIT;
}

/** 1만P 가 안 될 때 몇 P 더 모아야 쓸 수 있는지(쓸 수 있으면 0). */
export function pointsToNextUnit(balance: number): number {
  if (usableAmount(balance) > 0) return 0;
  return USE_UNIT - Math.max(0, Math.floor(Number.isFinite(balance) ? balance : 0));
}

/** 처음 골라 둘 금액: 고를 수 있는 금액 중 가진 포인트로 되는 가장 작은 것(없으면 가장 작은 것 — 단추가 꺼진 채 보인다). */
export function defaultAmount(place: UsePlaceId, balance: number): number {
  const all = allowedAmounts(place);
  return all.find((v) => v <= balance) ?? all[0] ?? USE_UNIT;
}

/** 쓰는 곳 한 줄 설명(시안 ABOUT) */
export const USE_ABOUT: Record<UsePlaceId, string> = {
  cert: "자격증을 딸 때 내는 발급비에서 빠져요",
  credit: "학점은행제 과목 수강료에서 빠져요",
};

/**
 * 상담이 꼭 필요한 이유(시안 MUST_TALK, 12/8). short: 목록 · 완료 화면, full: 금액 화면 한 문장.
 * 좁은 칸(큰 글씨)에서 "안내를 위해" · "상담이 꼭 필요해요"가 갈라지지 않게 붙임 띄어쓰기( )로 묶는다(시안 그대로).
 */
export const MUST_TALK: Record<UsePlaceId, { short: string; full: string }> = {
  cert: {
    short: "정확한 발급비 안내를 위해 상담이 꼭 필요해요",
    // 12/10 문구 변경(요청 문구 그대로)
    full: "한국직업능력연구원 정식 등록 자격증의 교육과정과 발급 절차는 자격증별로 안내가 필요해요. 포인트 사용을 신청하시면 담당자가 연락드려, 원하시는 자격증의 교육과정과 발급비, 발급 절차를 안내해 드려요.",
  },
  credit: {
    short: "나라에서 운영하는 학위 제도라 상담이 꼭 필요해요",
    // 12/10 문구 변경(요청 문구 그대로)
    full: "학점은행제는 나라에서 운영하는 학위 제도이므로, 최종학력 별로 과정이 조금씩 달라져 담당자가 확인 후 안내해 드려요.",
  },
};

/** 제3자 제공 동의 문구 버전. 문구(아래 CONSENT_ROWS)를 바꾸면 올린다 — 신청마다 어느 문구에 동의했는지 남는다. */
export const CONSENT_VERSION = "2026-12-09";

/** 제3자 제공 동의 내용(시안 그대로). 받는 곳은 쓰는 곳 기관. 보관 기간은 시안 예시라 운영 전 확인이 필요하다. */
export function consentRows(place: UsePlaceId): [string, string][] {
  return [
    ["받는 곳", findUsePlace(place)?.org ?? ""],
    ["목적", "포인트 사용 상담"],
    ["항목", "이름 · 휴대폰 번호"],
    ["보관", "상담 후 바로 삭제"],
  ];
}

/** 관리자 상담 신청 내용 머리(유입 표시). DB 0115 request_point_use 가 붙인다. */
export const POINT_USE_TOPIC_PREFIX = "[바로취업_포인트]";

export function isPointUseTopic(topic: string | null | undefined): boolean {
  return typeof topic === "string" && topic.startsWith(POINT_USE_TOPIC_PREFIX);
}

/** 관리자 목록에서 머리를 떼고 본문만 보여 줄 때 */
export function stripPointUsePrefix(topic: string): string {
  return isPointUseTopic(topic) ? topic.slice(POINT_USE_TOPIC_PREFIX.length).trimStart() : topic;
}

/** 사용 신청 상태(DB point_use_requests.status) */
export type PointUseStatus = "requested" | "used" | "cancelled" | "expired";

export function isPointUseStatus(v: unknown): v is PointUseStatus {
  return v === "requested" || v === "used" || v === "cancelled" || v === "expired";
}

/** 회원 화면 상태 이름 */
export const POINT_USE_STATUS_LABELS: Record<PointUseStatus, string> = {
  requested: "신청",
  used: "사용 완료",
  cancelled: "취소 · 되돌림",
  expired: "기간 지나 되돌림",
};

/** 회원 화면 상태 한 줄 설명(시안 RequestCard "신청 · 담당자가 연락 드려요") */
export function pointUseStatusNote(status: PointUseStatus): string {
  switch (status) {
    case "requested":
      return "담당자가 연락 드려요";
    case "used":
      return "상담 후 할인에 썼어요";
    case "cancelled":
      return "취소되어 교육포인트를 되돌려 드렸어요";
    case "expired":
      return "기간이 지나 교육포인트를 되돌려 드렸어요";
  }
}

/** 장부 사유 코드(DB 0115). 사용 신청으로 잠근 줄(-) · 취소해 되돌린 줄(+) */
export const POINT_USE_REASONS = { request: "use_request", cancel: "use_cancel" } as const;

/**
 * 회원 내역 줄 이름. 잠근 줄은 신청 상태에 따라(신청 · 사용 완료), 되돌린 줄은 "사용 취소 · 되돌림".
 * place 를 모르면(신청을 못 찾음) 쓰는 곳 없이.
 */
export function pointUseLedgerLabel(reason: string, place: string | undefined, status: PointUseStatus | undefined): string | null {
  const where = place ? findUsePlace(place)?.label : undefined;
  const head = where ? `${where} ` : "";
  if (reason === POINT_USE_REASONS.request) {
    if (status === "used") return `${head}사용 완료`;
    // 취소 · 기한 지나 되돌린 신청: 아래 "되돌림" 줄과 함께 보이므로 아직 차감 예정처럼 읽히지 않게
    if (status === "cancelled" || status === "expired") return `${head}사용 신청(취소됨)`;
    return `${head}사용 신청(상담 후 차감)`;
  }
  if (reason === POINT_USE_REASONS.cancel) return `${head}사용 취소 · 되돌림`;
  return null;
}

/** 회원 신청 오류 코드(DB 0115 request_point_use 가 던지는 것 + 서버 액션이 먼저 거르는 것). */
export type PointUseErrorCode =
  | "insufficient"
  | "not_verified"
  | "already_requested"
  | "invalid_amount"
  | "invalid_place"
  | "consent_required"
  | "not_member"
  | "credit_closed"
  | "cert_required"
  | "unconfirmed"
  | "hidden"
  | "login_required"
  | "unknown";

/** 오류 코드 → 화면 문구(한국어). 운영 빌드는 서버 오류 글을 지우므로, 화면은 늘 이 문구를 띄운다. */
export const POINT_USE_ERROR_MESSAGES: Record<PointUseErrorCode, string> = {
  insufficient: "교육포인트가 모자라요. 잔액을 확인하고 금액을 다시 골라 주세요.",
  not_verified: "휴대폰 인증을 마쳐야 쓸 수 있어요. 내 교육포인트에서 인증해 주세요.",
  already_requested: "방금 같은 신청을 했어요. 내 교육포인트에서 신청 내역을 확인해 주세요.",
  invalid_amount: "고를 수 없는 금액이에요. 금액을 다시 골라 주세요.",
  invalid_place: "쓰는 곳을 다시 골라 주세요.",
  consent_required: "개인정보 제3자 제공에 동의해야 신청할 수 있어요.",
  not_member: "회원 정보를 찾지 못했어요. 다시 로그인해 주세요.",
  credit_closed: "학점은행제 수강료에 쓰는 기능은 준비 중이에요.",
  cert_required: `어느 자격증에 쓸지 골라 주세요(최대 ${MAX_CERT_PICK}개).`,
  unconfirmed: "신청이 됐는지 확인하지 못했어요. 다시 누르기 전에 내 교육포인트에서 신청 내역을 먼저 확인해 주세요.",
  hidden: "지금은 교육포인트를 쓸 수 없어요.",
  login_required: "로그인한 뒤 신청할 수 있어요.",
  unknown: "신청하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
};

const DB_CODES: Record<string, PointUseErrorCode> = {
  point_use_insufficient: "insufficient",
  point_use_not_verified: "not_verified",
  point_use_already_requested: "already_requested",
  point_use_invalid_amount: "invalid_amount",
  point_use_invalid_place: "invalid_place",
  point_use_consent_required: "consent_required",
  point_use_not_member: "not_member",
  point_use_cert_required: "cert_required",
};

/** DB 오류 글에서 코드를 찾는다. 같은 쓰는 곳 처리 전 신청을 막는 unique 위반(23505)도 "이미 신청 중"으로. */
export function pointUseErrorFromDb(message: string | null | undefined, code?: string | null): PointUseErrorCode {
  const m = String(message ?? "");
  const hit = m.match(/point_use_[a-z_]+/);
  if (hit && DB_CODES[hit[0]]) return DB_CODES[hit[0]];
  if (code === "23505" && m.includes("uq_point_use_requests_open")) return "already_requested";
  return "unknown";
}

export function pointUseErrorMessage(code: PointUseErrorCode): string {
  return POINT_USE_ERROR_MESSAGES[code] ?? POINT_USE_ERROR_MESSAGES.unknown;
}

/** 관리자 처리 오류(DB 0115 admin_decide_point_use) → 문구 */
export function adminPointUseErrorMessage(error: string | undefined, status?: string): string {
  switch (error) {
    case "invalid_decision":
      return "사용 처리인지 취소인지 다시 골라주세요.";
    case "not_admin":
      return "관리자 계정만 처리할 수 있습니다.";
    case "not_found":
      return "신청을 찾지 못했습니다. 화면을 새로고침해 주세요.";
    case "already_decided":
      return `이미 처리된 신청입니다${status && isPointUseStatus(status) ? ` (${ADMIN_POINT_USE_STATUS_LABELS[status]})` : ""}. 화면을 새로고침해 주세요.`;
    default:
      return "처리하지 못했습니다. 잠시 뒤 다시 시도해주세요.";
  }
}

/** 관리자 화면 상태 이름 */
export const ADMIN_POINT_USE_STATUS_LABELS: Record<PointUseStatus, string> = {
  requested: "처리 전",
  used: "사용 처리",
  cancelled: "취소(되돌림)",
  expired: "기간 지나 환원",
};

/** "2026-12-09T…" → "2026.12.09" (한국 날짜) */
export function kstDotDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const k = new Date(d.getTime() + 9 * 3_600_000);
  return `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, "0")}.${String(k.getUTCDate()).padStart(2, "0")}`;
}
