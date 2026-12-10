/*
  앱 로그인 시트를 여는 작은 조각(app-login-sheet.tsx 에서 떼어 냄, 12/8 2차). 웹과 함께 쓰는 아래 탭(home-draft/bottom-tab-bar)도
  부를 수 있게 시트 화면 코드(로그인 단추 · 앱 로그인)를 끌어오지 않는다.
  - askLogin(reason): 손님이면 시트를 띄우고 true(누른 일은 하지 않는다). 회원이거나 웹(호스트가 없음)이면 false 라 부른 쪽이 하던 일을 그대로 한다.
  - 로그인 여부는 시트 호스트(AppLoginSheetHost, 앱일 때만 (site)/layout 에 하나)가 setLoginHostSignedIn 으로 알려 준다.
*/

export type LoginReason = "save" | "apply" | "my" | "resume" | "support" | "supportDetail" | "assessResult" | "employer" | "login";

export const LOGIN_SHEET_OPEN_EVENT = "baro:app-login-open";

/** 호스트가 알려 준 로그인 여부. null = 호스트 없음(웹, 또는 아직 그려지기 전) */
let hostSignedIn: boolean | null = null;

export function setLoginHostSignedIn(value: boolean | null) {
  hostSignedIn = value;
}

export interface LoginAsk {
  reason: LoginReason;
  /** 로그인 뒤 갈 곳. 없으면 지금 화면(찜 · 지원처럼 그 자리에서 이어 할 때). 아래 탭 마이 · 이력서는 그 탭 주소 */
  next?: string;
}

/** 손님이면 로그인 시트를 띄우고 true(누른 일은 하지 않는다). 회원 · 웹이면 false. */
export function askLogin(reason: LoginReason, next?: string): boolean {
  if (typeof window === "undefined" || hostSignedIn !== false) return false;
  window.dispatchEvent(new CustomEvent<LoginAsk>(LOGIN_SHEET_OPEN_EVENT, { detail: { reason, next } }));
  return true;
}
