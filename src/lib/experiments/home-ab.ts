/*
  앱 홈 A/B 테스트 — 앱(바로취업 앱)으로 홈(/)을 연 사람을 A(지금 홈) · B(새 홈)로 나눈다.

  켜고 끄기: 환경변수 HOME_AB_B_PERCENT (0~100, B 를 보여줄 비율). 없거나 0 이면 꺼짐 — 모두 기본 홈(APP_HOME_DEFAULT, 12-11부터 B).
  - 처음 홈을 열 때 proxy 가 비율대로 A 나 B 를 뽑아 쿠키(baro-ab-home)에 180일 남긴다. 같은 사람은 계속 같은 홈을 본다.
  - 비율을 바꿔도 이미 뽑힌 사람은 그대로다(새로 오는 사람만 새 비율). 처음부터 다시 나누려면 쿠키 이름을 바꾼다.
  - 끄면(0) 홈을 열 때 뽑아 둔 쿠키를 지운다 — 기록에 그룹 표시가 더 붙지 않는다.
  미리보기: 주소에 ?ab=b (또는 ?ab=a)를 붙이면 그 홈을 계속 본다(꺼져 있어도). 기록에는 home:b-preview 로 남아 결과에서 뺄 수 있다.
  ?ab=clear 로 미리보기를 푼다.
  기록: 화면 · 누름 기록(ui_events.variant)에 "home:a" · "home:b" 가 붙는다(ui-event-tracker 가 쿠키를 읽어 보낸다).
  홈뿐 아니라 그 사람의 다른 화면 기록에도 붙어, 홈 다음 행동(공고 보기 · 지원 등)까지 A · B 로 비교할 수 있다.

  이 파일은 proxy(요청 앞단) · 서버 · 브라우저 모두에서 쓴다 — 서버 전용 모듈을 가져오지 않는다.
*/

export const HOME_AB_COOKIE = "baro-ab-home";

/**
 * 테스트를 하지 않을 때(HOME_AB_B_PERCENT 0) 앱 홈. 12-11 B안으로 출시하기로 해 "b".
 * 테스트를 켜면 proxy 가 모두에게 그룹 쿠키를 주므로 이 값은 쓰이지 않는다. ?ab=a 미리보기로 A안을 볼 수 있다.
 */
export const APP_HOME_DEFAULT: "a" | "b" = "b";
export const HOME_AB_MAX_AGE = 60 * 60 * 24 * 180;

export type HomeAbValue = "a" | "b" | "a-preview" | "b-preview";
const VALUES: readonly HomeAbValue[] = ["a", "b", "a-preview", "b-preview"];

export function parseHomeAb(value: string | null | undefined): HomeAbValue | null {
  return value && (VALUES as readonly string[]).includes(value) ? (value as HomeAbValue) : null;
}

/** B 를 보여줄 비율(0~100). 숫자가 아니거나 범위 밖이면 0(꺼짐). */
export function homeAbShareOfB(raw: string | undefined = process.env.HOME_AB_B_PERCENT): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, n);
}

/**
 * 이 요청 뒤 쿠키가 어떻게 돼야 하는지. 그대로면 "keep", 지워야 하면 null, 새 값이면 그 값.
 * @param current 지금 쿠키 값
 * @param query 주소의 ?ab= 값
 * @param share B 비율(0~100)
 * @param rand 0 이상 1 미만 난수(테스트에서 바꿔 끼운다)
 */
export function nextHomeAbCookie(
  current: string | null | undefined,
  query: string | null | undefined,
  share: number,
  rand: () => number = Math.random,
): HomeAbValue | null | "keep" {
  const now = parseHomeAb(current);
  if (query === "a" || query === "b") {
    const want: HomeAbValue = `${query}-preview`;
    return now === want ? "keep" : want;
  }
  if (query === "clear" && now?.endsWith("-preview")) return share > 0 ? pick(share, rand) : null;
  if (now?.endsWith("-preview")) return "keep";
  if (share <= 0) return current ? null : "keep";
  if (now) return "keep";
  return pick(share, rand);
}

function pick(share: number, rand: () => number): "a" | "b" {
  return rand() * 100 < share ? "b" : "a";
}

/** 홈에 무엇을 보일지. 꺼져 있으면 미리보기만 따르고, 아니면 기본 홈(APP_HOME_DEFAULT). */
export function homeAbShown(cookie: string | null | undefined, share: number): "a" | "b" {
  const v = parseHomeAb(cookie);
  if (!v) return APP_HOME_DEFAULT;
  if (v.endsWith("-preview")) return v.startsWith("b") ? "b" : "a";
  return share > 0 && (v === "a" || v === "b") ? v : APP_HOME_DEFAULT;
}

/** 기록에 붙일 그룹 이름(ui_events.variant). 쿠키가 없으면 없음. */
export function homeAbVariantLabel(cookie: string | null | undefined): string | undefined {
  const v = parseHomeAb(cookie);
  return v ? `home:${v}` : undefined;
}

export const HOME_AB_VARIANT_PATTERN = /^home:(?:a|b)(?:-preview)?$/;
