/*
  앱 일자리 목록 "가까운" 정렬(확정안 lists.tsx B_SORTS 의 near)의 순수 계산. 서버(app-jobs-data.ts) · 화면(app-jobs-here.ts) · 테스트가 같이 쓴다.
  테스트: app-jobs-near.test.ts (node --import tsx --test)

  - 확정안은 "집에서의 거리"지만 앱에 저장된 집 주소가 없어, 휴대폰의 지금 위치로 잰다(사용자 합의). 그래서 카드 말도 "여기서 약 0.9km".
  - 위치는 주소(URL)에 넣지 않는다 — 기록 · 공유 링크에 개인 위치가 남지 않게. 대신 짧게 사는 쿠키로 서버에 건넨다:
      이름  baro_app_here
      값    "위도:경도" — 소수 셋째 자리(약 100m)로 반올림. 예) "37.250:127.070"
            (쉼표는 쿠키 값에 쓰지 않는 글자라 쌍점으로 잇는다)
      수명  하루(Max-Age=86400). Path=/ · SameSite=Lax, https 면 Secure. 화면(자바스크립트)이 쓰고 서버는 읽기만 한다(그래서 HttpOnly 아님)
    서버는 값을 다시 검사한다: 숫자 둘, 한국 둘레(위도 33~39 · 경도 124~132) 안. 틀리면 없는 셈 → 추천순으로 돌아가고 화면이 위치를 다시 묻는다.
  - 서버 정렬: 위치 둘레 네모(bbox)로 후보를 좁혀 id · 좌표만 받고(공고 전체를 읽지 않는다), 여기서 하버사인 거리로 세운다.
    반경 10km 로 시작해 모자라면 30km 로 한 번 넓힌다. 네모 안이 한 번에 받는 상한(1000건, PostgREST)을 넘으면 그만큼 좁혀 다시 받는다.
    반경 안(원 안) 공고만 쓰므로 받은 것 중 가까운 순 앞쪽은 정확하다(원 밖 공고는 모두 반경보다 멀다).
  - 좌표가 없는 공고는 이 정렬에서 빠진다. 큰 카드의 건수는 다른 정렬과 같은 "조건에 맞는 전체"로 두고,
    목록 끝에 "여기서 ○km 안 공고까지 보여 드렸어요"를 적어 건수와 목록 길이가 어긋나 보이지 않게 한다(app-jobs-screen.tsx).
*/

export const APP_HERE_COOKIE = "baro_app_here";
/** 쿠키 수명(초): 하루 */
export const APP_HERE_MAX_AGE = 60 * 60 * 24;

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** 한국 둘레(대략). 이 밖의 좌표는 받지 않는다 */
const KOREA = { minLat: 33, maxLat: 39, minLng: 124, maxLng: 132 };

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** 한국 둘레 안의 좌표인지 */
export function isKoreaPoint(p: GeoPoint): boolean {
  return (
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    p.lat >= KOREA.minLat &&
    p.lat <= KOREA.maxLat &&
    p.lng >= KOREA.minLng &&
    p.lng <= KOREA.maxLng
  );
}

/** 좌표 → 쿠키 값(소수 셋째 자리로 반올림). 한국 밖이면 null(쿠키를 쓰지 않는다) */
export function formatHereCookie(p: GeoPoint): string | null {
  const q = { lat: round3(p.lat), lng: round3(p.lng) };
  return isKoreaPoint(q) ? `${q.lat.toFixed(3)}:${q.lng.toFixed(3)}` : null;
}

/** 쿠키 값 → 좌표. 꼴이 틀리거나 한국 밖이면 null. 손으로 고친 값도 셋째 자리로 다시 반올림한다 */
export function parseHereCookie(value: string | null | undefined): GeoPoint | null {
  const m = /^(\d{1,3}(?:\.\d{1,6})?):(\d{1,3}(?:\.\d{1,6})?)$/.exec(decodeSafe(value ?? "").trim());
  if (!m) return null;
  const p = { lat: round3(Number(m[1])), lng: round3(Number(m[2])) };
  return isKoreaPoint(p) ? p : null;
}

function decodeSafe(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

const EARTH_KM = 6371.0088;
const rad = (d: number) => (d * Math.PI) / 180;

/** 두 점 사이 거리(km, 하버사인) */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface GeoBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/**
 * center 둘레 반경 km 의 원을 감싸는 네모. 하버사인과 같은 평균 반지름 기준 위도 1도 ≈ 111.195km, 경도는 cos(위도)배.
 * 1% 여유를 더해 원 가장자리(정북 · 정동 끝) 공고가 네모 밖으로 빠지지 않게 한다 — 원 밖 공고는 nearestWithin 이 거른다.
 */
export function boxAround(center: GeoPoint, km: number): GeoBox {
  const KM_PER_DEG = 111.195;
  const dLat = (km / KM_PER_DEG) * 1.01;
  const dLng = (km / (KM_PER_DEG * Math.max(0.2, Math.cos(rad(center.lat))))) * 1.01;
  return { minLat: center.lat - dLat, maxLat: center.lat + dLat, minLng: center.lng - dLng, maxLng: center.lng + dLng };
}

export interface NearPoint extends GeoPoint {
  id: string;
}

/** 반경 km 안 공고만, 가까운 순(같으면 id 순 — 쪽을 다시 받아도 차례가 같게) */
export function nearestWithin(points: NearPoint[], center: GeoPoint, km: number): { id: string; km: number }[] {
  return points
    .map((p) => ({ id: p.id, km: haversineKm(center, p) }))
    .filter((p) => p.km <= km)
    .sort((a, b) => a.km - b.km || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** 처음 반경 · 한 번 넓힐 때의 끝 반경 · 가장 작은 반경(km) */
export const NEAR_START_KM = 10;
export const NEAR_MAX_KM = 30;
const NEAR_MIN_KM = 0.5;
/** 네모 하나에서 한 번에 받는 후보 상한(PostgREST 한 번 1000줄) */
export const NEAR_FETCH_CAP = 1000;
/** 너무 많아 좁힐 때 노리는 네모 안 건수(상한보다 넉넉히 아래) */
const NEAR_TARGET = 700;
/** 네모를 받는 최대 횟수 */
const NEAR_TRIES = 4;

/** 네모 하나를 받은 결과: 받은 후보(상한까지)와 네모 안 전체 건수 */
export interface NearFetch {
  points: NearPoint[];
  total: number;
}

export interface NearPick {
  /** 가까운 순 공고 id 와 거리(반경 안 전부) */
  ranked: { id: string; km: number }[];
  /** 실제로 쓴 반경(km) */
  radiusKm: number;
  /** 네모가 끝내 상한을 넘어 어림으로 고른 경우(아주 붐비는 곳) */
  approximate: boolean;
}

/**
 * 가까운 순 후보 고르기. need = 보여 줄 공고 수(본 쪽 수 × 쪽 크기).
 * 10km 네모로 시작 → 상한을 넘으면 붐빔에 맞춰 좁혀 다시 받고, 원 안 공고가 need 보다 적으면 한 번만 넓힌다(30km 까지).
 * fetchBox 는 네모 안 후보(id · 좌표, 상한 NEAR_FETCH_CAP)와 네모 안 전체 건수를 돌려준다.
 */
export async function pickNearest(center: GeoPoint, need: number, fetchBox: (box: GeoBox, limit: number) => Promise<NearFetch>): Promise<NearPick> {
  let km = NEAR_START_KM;
  let widened = false;
  let best: NearPick | null = null;
  let last: NearPick | null = null;
  for (let i = 0; i < NEAR_TRIES; i++) {
    const got = await fetchBox(boxAround(center, km), NEAR_FETCH_CAP);
    if (got.total > got.points.length) {
      // 상한을 넘었다: 받은 것만으로는 가까운 순이 틀릴 수 있다. 붐빔(네모 안 건수)에 맞춰 좁힌다
      last = { ranked: nearestWithin(got.points, center, km), radiusKm: km, approximate: true };
      const next = Math.max(NEAR_MIN_KM, Math.min(km * 0.9, km * Math.sqrt(NEAR_TARGET / got.total)));
      if (best && best.radiusKm >= next) break;
      if (next >= km) break;
      km = next;
      continue;
    }
    best = { ranked: nearestWithin(got.points, center, km), radiusKm: km, approximate: false };
    // need 보다 "많아야" 멈춘다 — 딱 need 개면 반경 밖에 더 있는지 모르는데 "더 보기"가 사라져 더 먼 공고를 영영 못 본다
    if (best.ranked.length > need || widened || km >= NEAR_MAX_KM) break;
    // 모자라면 끝 반경(30km)으로 한 번 넓힌다. 그 네모가 상한을 넘을 만큼 붐비면 위 갈래가 붐빔에 맞춰 다시 좁힌다
    widened = true;
    km = NEAR_MAX_KM;
  }
  return best ?? last ?? { ranked: [], radiusKm: km, approximate: false };
}

/**
 * 카드 윗줄의 거리 말(확정안 Distance "집에서 약 0.9km" → 지금 위치 기준이라 "여기서"). 한 덩어리로 줄이 갈리지 않게 nbsp 로 잇는다.
 * 1km 미만은 0.1km 단위(가장 작게 0.1km), 그 위는 확정안처럼 소수 첫째 자리(3.0 은 "3km").
 */
export function hereDistanceLabel(km: number): string {
  const v = Math.max(0.1, Math.round(km * 10) / 10);
  return `여기서 약 ${v}km`;
}

/** 30km 안에 맞는 공고가 하나도 없을 때 더 멀리 찾아보는 반경(km) 차례: 이웃 시 · 도까지, 그래도 없으면 전국 */
export const NEAR_FAR_STEPS = [100, 600] as const;

/**
 * 가까운 곳(30km)에 맞는 공고가 없을 때: 빈 화면 대신 더 먼 공고를 가까운 순으로 보여 주려고 반경을 차례로 넓혀 찾는다(12/10 피드백).
 * 처음으로 공고가 나온 반경에서 멈춘다. 네모가 상한을 넘으면 받은 것 안에서 고른다(approximate).
 */
export async function pickFarNearest(center: GeoPoint, fetchBox: (box: GeoBox, limit: number) => Promise<NearFetch>): Promise<NearPick> {
  let pick: NearPick = { ranked: [], radiusKm: NEAR_MAX_KM, approximate: false };
  for (const km of NEAR_FAR_STEPS) {
    const got = await fetchBox(boxAround(center, km), NEAR_FETCH_CAP);
    pick = { ranked: nearestWithin(got.points, center, km), radiusKm: km, approximate: got.total > got.points.length };
    if (pick.ranked.length > 0) break;
  }
  return pick;
}

/** 목록 끝 "여기서 ○km 안" 의 반경 말(1km 아래는 소수 첫째 자리, 그 위는 정수) */
export function nearRadiusLabel(km: number): string {
  return km < 1 ? `${Math.max(0.1, Math.round(km * 10) / 10)}km` : `${Math.round(km)}km`;
}
