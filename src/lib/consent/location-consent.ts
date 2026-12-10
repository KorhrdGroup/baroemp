/*
  위치기반서비스 이용약관 동의(위치정보법)의 순수 판단. 화면(location-consent-host) · 서버(액션 · 일자리 목록) · 테스트가 같이 쓴다.
  테스트: location-consent.test.ts

  - 회원: profiles.location_consent_at(0121). 문자열 = 동의, null = 미동의 · 철회. undefined = 칸을 못 읽음(0121 적용 전) → 이 기기 저장으로 대신 본다.
  - 비회원(또는 칸을 못 읽은 회원): 이 기기 localStorage(LOCATION_CONSENT_STORAGE_KEY)에 동의 시각만 둔다. 쿠키로 남기지 않는다(서버로 보내지 않음).
  - 동의가 없으면 휴대폰 위치를 묻지 않고(허용 창보다 먼저 우리 동의 창), 이미 권한이 있어도 조용히 내 위치로 옮기지 않는다.
*/

export const LOCATION_CONSENT_STORAGE_KEY = "baro_location_consent";

/** 동의를 어디에 두는지: 회원이고 칸을 읽었으면 서버, 아니면 이 기기 */
export type LocationConsentMode = "server" | "local";

export function locationConsentMode(input: { signedIn: boolean; serverConsentAt: string | null | undefined }): LocationConsentMode {
  return input.signedIn && input.serverConsentAt !== undefined ? "server" : "local";
}

/** 이 기기에 둔 값이 동의로 읽히는지(날짜로 읽히는 문자열만) */
export function isLocalLocationConsent(value: string | null | undefined): boolean {
  if (!value) return false;
  return Number.isFinite(Date.parse(value));
}

/** 지금 동의가 있는지 */
export function hasLocationConsent(input: {
  mode: LocationConsentMode;
  serverConsentAt: string | null | undefined;
  localValue: string | null | undefined;
}): boolean {
  return input.mode === "server" ? Boolean(input.serverConsentAt) : isLocalLocationConsent(input.localValue);
}

/**
 * 서버가 위치 쿠키(baro_app_here)를 써도 되는지. 회원이 동의를 철회(또는 한 적 없음 — null)했으면 쓰지 않는다.
 * 비회원은 서버가 동의를 알 수 없어(이 기기 저장), 화면이 동의 뒤에만 쿠키를 쓰는 것에 맡긴다. 칸을 못 읽었으면(undefined) 막지 않는다.
 */
export function serverMayUseHere(input: { signedIn: boolean; locationConsentAt: string | null | undefined }): boolean {
  return !(input.signedIn && input.locationConsentAt === null);
}

/* ── 이용 · 제공 사실 확인자료(위치정보법 제16조 제2항) ── */

/** 기록하는 용도. 좌표는 남기지 않는다(시각 · 회원(또는 비회원 번호) · 용도만). */
export const LOCATION_USE_PURPOSES = ["near_jobs", "job_map"] as const;
export type LocationUsePurpose = (typeof LOCATION_USE_PURPOSES)[number];

export function parseLocationUsePurpose(value: unknown): LocationUsePurpose | null {
  return (LOCATION_USE_PURPOSES as readonly unknown[]).includes(value) ? (value as LocationUsePurpose) : null;
}

/** 한국 날짜(YYYY-MM-DD). 하루 한 번만 기록할 때의 기준 */
export function kstDay(now: Date): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 하루 한 번 기록의 열쇠(누가 · 용도 · 날짜). 누가 없으면 null(기록하지 않음) */
export function locationUseKey(who: string | null | undefined, purpose: LocationUsePurpose, now: Date): string | null {
  if (!who) return null;
  return `${who}|${purpose}|${kstDay(now)}`;
}
