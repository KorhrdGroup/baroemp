import { APP_HERE_COOKIE, APP_HERE_MAX_AGE, formatHereCookie, parseHereCookie, type GeoPoint } from "@/lib/app-shell/app-jobs-near";
import { ensureLocationConsent, hasLocationConsentNow } from "@/features/location-consent/location-consent-ask";

/*
  앱 일자리 목록 "가까운" 정렬의 기기 쪽(브라우저에서만 부른다): 휴대폰 위치를 묻고, 짧게 사는 쿠키에 둔다.
  쿠키 이름 · 값 꼴 · 수명은 lib/app-shell/app-jobs-near.ts 머리말(baro_app_here, "위도:경도" 소수 셋째 자리, 하루).
  위치는 주소(URL)에 넣지 않는다 — 서버(app-jobs-data.ts loadAppJobsViewer)가 이 쿠키를 읽는다.
  위치기반서비스 동의(위치정보법)가 먼저다: 동의가 없으면 휴대폰 허용 창보다 먼저 우리 동의 창을 띄우고(ensureLocationConsent),
  거부하면 위치를 묻지 않는다("declined" — 동네를 직접 고르는 기존 흐름). 동의가 없으면 받아 둔 쿠키도 쓰지 않는다(readHere).
*/

/** 이 기기에 받아 둔 위치(쿠키). 없거나 틀리면 null. 위치기반서비스 동의가 없으면(철회 등) 있어도 null */
export function readHere(): GeoPoint | null {
  if (!hasLocationConsentNow()) return null;
  return parseHereCookie(readHereCookie());
}

function writeHere(p: GeoPoint): boolean {
  const value = formatHereCookie(p);
  if (!value) return false;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${APP_HERE_COOKIE}=${value}; Max-Age=${APP_HERE_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  return parseHereCookie(readHereCookie()) !== null;
}

function readHereCookie(): string | undefined {
  const hit = document.cookie.split(/;\s*/).find((c) => c.startsWith(`${APP_HERE_COOKIE}=`));
  return hit?.slice(APP_HERE_COOKIE.length + 1);
}

/** ok = 쿠키에 둠 · declined = 위치기반서비스 동의 안 함 · denied = 휴대폰 허용 안 함 · failed = 못 찾음(시간 넘김 · 기기에 위치 없음 · 한국 밖) */
export type HereResult = "ok" | "declined" | "denied" | "failed";

/** 위치기반서비스 동의를 확인(없으면 동의 창)한 뒤 휴대폰에 지금 위치를 묻는다(정확도 낮게, 10초). 처음이면 휴대폰이 허용 창을 띄운다 */
export async function askHere(): Promise<HereResult> {
  if (!(await ensureLocationConsent())) return "declined";
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) {
      resolve("failed");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(writeHere({ lat: pos.coords.latitude, lng: pos.coords.longitude }) ? "ok" : "failed"),
      (e) => resolve(e.code === e.PERMISSION_DENIED ? "denied" : "failed"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  });
}

/** 위치기반서비스 동의를 하지 않았을 때 띄우는 말(동네를 직접 고르는 흐름은 그대로) */
export const HERE_DECLINED_NOTICE = "위치기반서비스에 동의하면 가까운 공고를 볼 수 있어요. 동네를 직접 골라도 돼요";
/** 위치 허용을 안 했을 때 띄우는 말 */
export const HERE_NOTICE = "위치를 허용하면 가까운 공고를 볼 수 있어요";
/** 허용은 했는데 위치를 못 찾았을 때(시간 넘김 · 한국 밖 · 기기에 위치 없음) */
export const HERE_FAIL_NOTICE = "지금 위치를 찾지 못했어요. 잠시 뒤 다시 눌러 주세요";
