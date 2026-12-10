import { APP_HERE_COOKIE } from "@/lib/app-shell/app-jobs-near";
import { recordLocationUseAction } from "./location-consent-actions";
import {
  hasLocationConsent,
  kstDay,
  isLocalLocationConsent,
  LOCATION_CONSENT_STORAGE_KEY,
  locationConsentMode,
  type LocationConsentMode,
  type LocationUsePurpose,
} from "@/lib/consent/location-consent";

/*
  위치기반서비스 동의를 화면 어디서나 묻는 길(브라우저에서만 부른다). 시트 · 창 그리기는 location-consent-host.tsx(레이아웃에 하나).
  - ensureLocationConsent(): 동의가 있으면 곧바로 true. 없으면 동의 시트(앱) · 창(웹)을 띄우고 동의(저장까지 끝남)했는지 돌려준다.
    휴대폰 위치 허용 창보다 먼저 부른다. 거부하면 false — 부른 쪽은 위치를 묻지 않고 동네를 직접 고르는 기존 흐름으로.
  - hasLocationConsentNow(): 묻지 않고 지금 동의가 있는지만(이미 권한이 있을 때 조용히 내 위치로 옮기는 자동 동작용).
  - markLocationConsent(): 설정에서 켜고 끈 뒤 상태를 맞춘다(철회면 기기 저장 · 위치 쿠키도 지운다).
*/

const OPEN_EVENT = "baro:location-consent-open";
const CHANGED_EVENT = "baro:location-consent-changed";

export const LOCATION_CONSENT_OPEN_EVENT = OPEN_EVENT;
export const LOCATION_CONSENT_CHANGED_EVENT = CHANGED_EVENT;

interface HostState {
  mode: LocationConsentMode;
  serverConsentAt: string | null | undefined;
}

let host: HostState | null = null;
let waiting: ((agreed: boolean) => void)[] = [];

/** 레이아웃의 호스트가 로그인 여부 · 서버 동의 값을 알린다(null = 호스트가 사라짐) */
export function setLocationConsentHost(input: { signedIn: boolean; serverConsentAt: string | null | undefined } | null): void {
  host = input ? { mode: locationConsentMode(input), serverConsentAt: input.serverConsentAt } : null;
  // 설정 줄(useSyncExternalStore)이 호스트가 준비된 뒤의 값을 다시 읽게
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(CHANGED_EVENT));
}

/** 동의 상태가 바뀌면(호스트 준비 · 동의 · 철회) 부른다. useSyncExternalStore 의 subscribe */
export function subscribeLocationConsent(onChange: () => void): () => void {
  window.addEventListener(CHANGED_EVENT, onChange);
  return () => window.removeEventListener(CHANGED_EVENT, onChange);
}

export function locationConsentHostMode(): LocationConsentMode | null {
  return host?.mode ?? null;
}

export function readLocalLocationConsent(): string | null {
  try {
    return window.localStorage.getItem(LOCATION_CONSENT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeLocal(value: string | null): void {
  try {
    if (value) window.localStorage.setItem(LOCATION_CONSENT_STORAGE_KEY, value);
    else window.localStorage.removeItem(LOCATION_CONSENT_STORAGE_KEY);
  } catch {
    /* 저장소를 못 쓰는 브라우저 — 이번 화면 동안만 기억한다 */
  }
}

/** 위치 쿠키(가까운 공고용, app-jobs-here.ts writeHere) 지우기 */
export function clearHereCookie(): void {
  document.cookie = `${APP_HERE_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
}

/** 이번 화면에서만 기억하는 비회원 동의(저장소를 못 쓰는 브라우저) */
let sessionLocal: string | null = null;

export function hasLocationConsentNow(): boolean {
  if (!host) return false;
  const localValue = readLocalLocationConsent() ?? sessionLocal;
  return hasLocationConsent({ mode: host.mode, serverConsentAt: host.serverConsentAt, localValue });
}

/** 동의 · 철회 뒤 상태 맞추기. consentAt = 동의 시각, null = 철회 */
export function markLocationConsent(consentAt: string | null): void {
  if (host?.mode === "server") host = { ...host, serverConsentAt: consentAt };
  if (consentAt) {
    if (!host || host.mode === "local") {
      writeLocal(consentAt);
      sessionLocal = consentAt;
    }
  } else {
    writeLocal(null);
    sessionLocal = null;
    clearHereCookie();
  }
  window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: { consentAt } }));
}

/** 동의가 있으면 true, 없으면 동의 창을 띄워 답을 기다린다. 호스트가 없으면(레이아웃 밖) 묻지 못해 false */
export function ensureLocationConsent(): Promise<boolean> {
  if (hasLocationConsentNow()) return Promise.resolve(true);
  if (!host) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    waiting.push(resolve);
    window.dispatchEvent(new CustomEvent(OPEN_EVENT));
  });
}

/** 호스트가 창을 닫을 때 기다리던 쪽에 답한다(두 번 눌러 쌓인 요청도 같은 답) */
export function answerLocationConsent(agreed: boolean): void {
  const list = waiting;
  waiting = [];
  for (const resolve of list) resolve(agreed);
}

/** 이 기기에 둔 값이 동의로 읽히는지(설정 화면 표시) */
export function localLocationConsentAt(): string | null {
  const v = readLocalLocationConsent() ?? sessionLocal;
  return isLocalLocationConsent(v) ? v : null;
}

/** 동의를 하지 않았을 때 지도에 띄우는 말 */
export const LOCATION_DECLINED_NOTICE = "위치기반서비스에 동의하면 내 위치로 옮길 수 있어요. 동네를 직접 골라도 돼요.";

const USE_LOGGED_KEY = "baro_location_use_logged";

/**
 * 화면(기기)에서 위치를 쓴 때(지도 "내 위치")의 이용 기록을 서버에 남긴다 — 좌표 없이 용도만, 이 기기에서 하루 한 번.
 * 서버도 하루 한 번으로 거른다. 실패해도 화면은 그대로.
 */
export function noteLocationUse(purpose: LocationUsePurpose): void {
  const mark = `${purpose}|${kstDay(new Date())}`;
  try {
    const seen = (window.localStorage.getItem(USE_LOGGED_KEY) ?? "").split(",");
    if (seen.includes(mark)) return;
    window.localStorage.setItem(USE_LOGGED_KEY, [...seen.filter((v) => v.endsWith(kstDay(new Date()))), mark].join(","));
  } catch {
    /* 저장소를 못 쓰면 서버의 하루 한 번에 맡긴다 */
  }
  void recordLocationUseAction(purpose).catch(() => {});
}
