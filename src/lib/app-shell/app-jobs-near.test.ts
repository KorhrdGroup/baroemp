import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NEAR_FETCH_CAP,
  NEAR_MAX_KM,
  NEAR_START_KM,
  boxAround,
  formatHereCookie,
  haversineKm,
  hereDistanceLabel,
  isKoreaPoint,
  nearRadiusLabel,
  nearestWithin,
  parseHereCookie,
  pickFarNearest,
  pickNearest,
  type GeoBox,
  type NearPoint,
} from "./app-jobs-near";

const YEONGTONG = { lat: 37.25, lng: 127.07 };

test("위치 쿠키: 소수 셋째 자리로 반올림해 '위도:경도'로 적고, 읽을 때 다시 검사한다", () => {
  assert.equal(formatHereCookie({ lat: 37.25049, lng: 127.07151 }), "37.250:127.072");
  assert.deepEqual(parseHereCookie("37.250:127.072"), { lat: 37.25, lng: 127.072 });
  // 손으로 고친 자릿수도 셋째 자리로
  assert.deepEqual(parseHereCookie("37.123456:127.987654"), { lat: 37.123, lng: 127.988 });
  // 주소 인코딩된 값도 읽는다
  assert.deepEqual(parseHereCookie("37.250%3A127.070"), { lat: 37.25, lng: 127.07 });
});

test("위치 쿠키: 꼴이 틀리거나 한국 밖이면 없는 셈", () => {
  for (const v of [undefined, null, "", "abc", "37.25,127.07", "37.25:", ":127.07", "-37.25:127.07", "37.25:127.07:1", "1e1:127"]) {
    assert.equal(parseHereCookie(v), null, String(v));
  }
  assert.equal(parseHereCookie("40.000:127.000"), null); // 위도 39 넘음
  assert.equal(parseHereCookie("37.000:133.000"), null); // 경도 132 넘음
  assert.equal(parseHereCookie("32.900:127.000"), null);
  assert.equal(formatHereCookie({ lat: 35.68, lng: 139.76 }), null); // 도쿄
  assert.equal(formatHereCookie({ lat: Number.NaN, lng: 127 }), null);
  assert.equal(isKoreaPoint({ lat: 33.5, lng: 126.5 }), true); // 제주
});

test("하버사인 거리: 서울시청 ↔ 수원시청 약 34km, 같은 점은 0", () => {
  const seoul = { lat: 37.5663, lng: 126.9779 };
  const suwon = { lat: 37.2636, lng: 127.0286 };
  const d = haversineKm(seoul, suwon);
  assert.ok(d > 33 && d < 35, String(d));
  assert.equal(haversineKm(seoul, seoul), 0);
  // 위도 0.01도 ≈ 1.11km
  assert.ok(Math.abs(haversineKm(YEONGTONG, { lat: 37.26, lng: 127.07 }) - 1.112) < 0.01);
});

test("네모는 반경 원을 감싼다(네 끝이 반경보다 조금 바깥 — 1% 여유)", () => {
  const b = boxAround(YEONGTONG, 10);
  const north = haversineKm(YEONGTONG, { lat: b.maxLat, lng: YEONGTONG.lng });
  const east = haversineKm(YEONGTONG, { lat: YEONGTONG.lat, lng: b.maxLng });
  // 원 가장자리(정확히 10km) 공고가 네모 밖으로 빠지지 않는다
  assert.ok(north >= 10 && north < 10.2, `north ${north}`);
  assert.ok(east >= 10 && east < 10.2, `east ${east}`);
});

test("반경 안만 가까운 순, 같은 거리면 id 순", () => {
  const pts: NearPoint[] = [
    { id: "c", lat: 37.26, lng: 127.07 },
    { id: "far", lat: 37.5, lng: 127.07 },
    { id: "b", lat: 37.26, lng: 127.07 },
    { id: "a", lat: 37.251, lng: 127.07 },
  ];
  assert.deepEqual(
    nearestWithin(pts, YEONGTONG, 10).map((p) => p.id),
    ["a", "b", "c"],
  );
});

/** 격자로 공고를 깔아 두고 네모 조회를 흉내 낸다(상한 · 전체 건수) */
function fakeFetch(points: NearPoint[]) {
  const calls: GeoBox[] = [];
  const fetchBox = async (box: GeoBox, limit: number) => {
    calls.push(box);
    const hit = points.filter((p) => p.lat >= box.minLat && p.lat <= box.maxLat && p.lng >= box.minLng && p.lng <= box.maxLng);
    return { points: hit.slice(0, limit), total: hit.length };
  };
  return { fetchBox, calls };
}

function grid(center: { lat: number; lng: number }, spanDeg: number, step: number): NearPoint[] {
  const out: NearPoint[] = [];
  for (let y = -spanDeg; y <= spanDeg + 1e-9; y += step) {
    for (let x = -spanDeg; x <= spanDeg + 1e-9; x += step) out.push({ id: `${y.toFixed(4)}_${x.toFixed(4)}`, lat: center.lat + y, lng: center.lng + x });
  }
  return out;
}

test("가까운 순 고르기: 10km 안에 넉넉하면 한 번에", async () => {
  const pts = grid(YEONGTONG, 0.08, 0.01); // 약 ±9km, 17×17 = 289건
  const { fetchBox, calls } = fakeFetch(pts);
  const pick = await pickNearest(YEONGTONG, 24, fetchBox);
  assert.equal(calls.length, 1);
  assert.equal(pick.radiusKm, NEAR_START_KM);
  assert.equal(pick.approximate, false);
  assert.ok(pick.ranked.length >= 24);
  assert.equal(pick.ranked[0].km, 0);
  for (let i = 1; i < pick.ranked.length; i++) assert.ok(pick.ranked[i - 1].km <= pick.ranked[i].km);
});

test("가까운 순 고르기: 모자라면 한 번만 넓힌다(30km 까지)", async () => {
  const pts = [{ id: "near", lat: 37.26, lng: 127.07 }, { id: "mid", lat: 37.4, lng: 127.07 }, { id: "out", lat: 38.2, lng: 127.07 }];
  const { fetchBox, calls } = fakeFetch(pts);
  const pick = await pickNearest(YEONGTONG, 12, fetchBox);
  assert.equal(calls.length, 2);
  assert.equal(pick.radiusKm, NEAR_MAX_KM);
  assert.deepEqual(
    pick.ranked.map((p) => p.id),
    ["near", "mid"],
  );
});

test("가까운 순 고르기: 반경 안이 딱 보여 줄 수(need)만큼이면 넓혀서 더 먼 공고가 남았는지 본다", async () => {
  // 10km 안 24건(영통 바로 옆) + 11~14km 50건(북쪽). need=24 에서 멈추면 "더 보기"가 사라져 먼 공고를 영영 못 본다
  const close: NearPoint[] = Array.from({ length: 24 }, (_, i) => ({ id: `c${String(i).padStart(2, "0")}`, lat: YEONGTONG.lat + i * 0.001, lng: YEONGTONG.lng }));
  const far: NearPoint[] = Array.from({ length: 50 }, (_, i) => ({ id: `f${String(i).padStart(2, "0")}`, lat: YEONGTONG.lat + 0.1 + i * 0.0005, lng: YEONGTONG.lng }));
  const { fetchBox } = fakeFetch([...close, ...far]);
  const pick = await pickNearest(YEONGTONG, 24, fetchBox);
  assert.equal(pick.radiusKm, NEAR_MAX_KM);
  assert.equal(pick.ranked.length, 74);
  assert.ok(pick.ranked.length > 24);
});

test("가까운 순 고르기: 네모가 상한(1000)을 넘으면 좁혀 다시 받고, 앞쪽은 정확하다", async () => {
  const pts = grid(YEONGTONG, 0.1, 0.002); // 101×101 = 10,201건(아주 붐빔)
  const { fetchBox, calls } = fakeFetch(pts);
  const pick = await pickNearest(YEONGTONG, 240, fetchBox);
  assert.ok(calls.length >= 2 && calls.length <= 4, String(calls.length));
  assert.equal(pick.approximate, false);
  assert.ok(pick.radiusKm < NEAR_START_KM);
  assert.ok(pick.ranked.length >= 240 && pick.ranked.length <= NEAR_FETCH_CAP, String(pick.ranked.length));
  // 전체에서 직접 센 가까운 순 240건과 같다
  const truth = nearestWithin(pts, YEONGTONG, 100).slice(0, 240).map((p) => p.km);
  assert.deepEqual(pick.ranked.slice(0, 240).map((p) => p.km), truth);
});

test("가까운 순 고르기: 근처에 공고가 없으면 빈 목록(30km)", async () => {
  const { fetchBox } = fakeFetch([]);
  const pick = await pickNearest(YEONGTONG, 12, fetchBox);
  assert.deepEqual(pick.ranked, []);
  assert.equal(pick.radiusKm, NEAR_MAX_KM);
});

test("먼 공고 찾기: 30km 안에 없으면 100km, 그래도 없으면 전국에서 가까운 순", async () => {
  // 영통에서 약 55km(위도 0.5도) · 약 220km(위도 2도 아래)
  const mid = { id: "mid", lat: YEONGTONG.lat + 0.5, lng: YEONGTONG.lng };
  const farA = { id: "far-a", lat: YEONGTONG.lat - 2, lng: YEONGTONG.lng };
  const farB = { id: "far-b", lat: YEONGTONG.lat - 1.5, lng: YEONGTONG.lng };
  const first = await pickFarNearest(YEONGTONG, fakeFetch([mid, farA]).fetchBox);
  assert.deepEqual(first.ranked.map((p) => p.id), ["mid"]);
  assert.equal(first.radiusKm, 100);
  const second = await pickFarNearest(YEONGTONG, fakeFetch([farA, farB]).fetchBox);
  assert.deepEqual(second.ranked.map((p) => p.id), ["far-b", "far-a"]);
  assert.equal(second.radiusKm, 600);
  const none = await pickFarNearest(YEONGTONG, fakeFetch([]).fetchBox);
  assert.deepEqual(none.ranked, []);
});

test("카드 거리 말: 1km 미만은 0.1km 단위, 그 위는 소수 첫째 자리, 한 덩어리(nbsp)", () => {
  assert.equal(hereDistanceLabel(0.94), "여기서 약 0.9km");
  assert.equal(hereDistanceLabel(0.01), "여기서 약 0.1km");
  assert.equal(hereDistanceLabel(0), "여기서 약 0.1km");
  assert.equal(hereDistanceLabel(2.96), "여기서 약 3km");
  assert.equal(hereDistanceLabel(12.34), "여기서 약 12.3km");
  assert.doesNotMatch(hereDistanceLabel(5), / /);
});

test("반경 말: 1km 아래는 소수 첫째 자리, 그 위는 정수", () => {
  assert.equal(nearRadiusLabel(30), "30km");
  assert.equal(nearRadiusLabel(2.96), "3km");
  assert.equal(nearRadiusLabel(0.5), "0.5km");
});
