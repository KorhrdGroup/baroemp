import { test } from "node:test";
import assert from "node:assert/strict";
import {
  appMapFilterFromSearch,
  appMapHref,
  appMapIgnoredLabels,
  appMapSearch,
  appMapServerFilter,
  clampMapBox,
  countText,
  focusCenterLat,
  groupCellBox,
  groupOnScreen,
  mergeById,
  morePages,
  needsScreenFilter,
  passesScreenFilter,
  postedAgeText,
  resolveAppMapFilter,
  serverCellSpan,
  uncoveredBox,
  workBand,
} from "./app-job-map-view";

test("workBand: 확정안 readHours 와 같은 거르기 값", () => {
  assert.deepEqual(workBand("09:00~12:00"), { band: "morning", short: true });
  assert.deepEqual(workBand("08:00~13:00"), { band: "morning", short: false });
  assert.deepEqual(workBand("13:00~17:00"), { band: "afternoon", short: true });
  assert.deepEqual(workBand("12:00~18:00"), { band: "afternoon", short: false });
  assert.deepEqual(workBand("09:00~18:00"), { band: "full", short: false });
  // 밤을 넘기면 하루 종일(길이는 다음 날까지 센다)
  assert.deepEqual(workBand("22:00~다음 날 02:00"), { band: "full", short: true });
  assert.equal(workBand(""), null);
  assert.equal(workBand("주간 근무"), null);
});

test("passesScreenFilter: 근무시간 · 공공 일자리", () => {
  const morning = { hours: "09:00~12:00", company: "수원시청" };
  const unknown = { hours: "", company: "행복요양원" };
  assert.equal(passesScreenFilter(morning, { hours: "", publicOnly: false }), true);
  assert.equal(passesScreenFilter(morning, { hours: "morning", publicOnly: true }), true);
  assert.equal(passesScreenFilter(morning, { hours: "short", publicOnly: false }), true);
  assert.equal(passesScreenFilter(morning, { hours: "afternoon", publicOnly: false }), false);
  // 근무시간을 못 읽은 공고는 시간 알약이 켜지면 빠진다
  assert.equal(passesScreenFilter(unknown, { hours: "full", publicOnly: false }), false);
  assert.equal(passesScreenFilter(unknown, { hours: "", publicOnly: true }), false);
  // 학원은 공공 일자리가 아니다(isPublicEmployer)
  assert.equal(passesScreenFilter({ hours: "", company: "시립학원" }, { hours: "", publicOnly: true }), false);
});

test("resolveAppMapFilter · appMapSearch: 목록과 같은 이름 + hours · public", () => {
  const f = resolveAppMapFilter({ keyword: "요양", region: "gyeonggi", sgg: "화성시", category: "care_worker", hours: "morning", public: "1", sort: "latest" });
  assert.equal(f.list.keyword, "요양");
  assert.equal(f.list.region, "gyeonggi");
  assert.deepEqual(f.list.sgg, ["화성시"]);
  assert.equal(f.hours, "morning");
  assert.equal(f.publicOnly, true);
  assert.equal(appMapSearch(f), "keyword=%EC%9A%94%EC%96%91&region=gyeonggi&sgg=%ED%99%94%EC%84%B1%EC%8B%9C&category=care_worker&sort=latest&hours=morning&public=1");
  // 모르는 시간 값 · public 아닌 값은 버린다
  const g = resolveAppMapFilter({ hours: "night", public: "yes" });
  assert.equal(g.hours, "");
  assert.equal(g.publicOnly, false);
  assert.equal(needsScreenFilter(g), false);
  assert.equal(needsScreenFilter(f), true);
});

test("appMapHref: 자리 · from=list", () => {
  const f = resolveAppMapFilter({ category: "cook" });
  assert.equal(appMapHref(f, null), "/jobs/map?category=cook");
  assert.equal(
    appMapHref(f, null, { fromList: true, view: { lat: 37.123456, lng: 127.000001, level: 5 } }),
    "/jobs/map?category=cook&from=list&lat=37.12346&lng=127.00000&level=5",
  );
  // 희망 지역이 기본인 회원이 전국을 보면 region=all
  assert.equal(appMapHref(resolveAppMapFilter({ region: "all" }, "seoul"), "seoul"), "/jobs/map?region=all");
});

test("appMapServerFilter · appMapIgnoredLabels", () => {
  const f = resolveAppMapFilter({ keyword: "경비", category: "security,cook", beginner: "1", work: "part_time", pay: "hourly", payMin: "12000" }).list;
  assert.deepEqual(appMapServerFilter(f), { keyword: "경비", category: "security,cook", beginner: "1", closingSoon: undefined });
  assert.deepEqual(appMapIgnoredLabels(f), ["근무 형태", "급여 조건"]);
});

test("postedAgeText: 한국 날짜로 오늘 · 어제 · n일 전", () => {
  const now = Date.parse("2026-12-09T01:00:00Z"); // 한국 10시
  assert.equal(postedAgeText("2026-12-08T16:00:00Z", now), "오늘"); // 한국 12/9 01시
  assert.equal(postedAgeText("2026-12-08T14:00:00Z", now), "어제"); // 한국 12/8 23시
  assert.equal(postedAgeText("2026-12-05T03:00:00Z", now), "4일 전");
  assert.equal(postedAgeText(null, now), "");
  assert.equal(postedAgeText("아무 글자", now), "");
});

test("uncoveredBox: 위 막대 · 아래 판에 가린 띠를 뺀다", () => {
  const b = { south: 37, west: 127, north: 38, east: 128 };
  assert.deepEqual(uncoveredBox(b, 1000, 100, 400), { south: 37.4, west: 127, north: 37.9, east: 128 });
  // 가린 띠가 너무 크면 1/4 은 남긴다
  const tight = uncoveredBox(b, 1000, 500, 500);
  assert.ok(Math.abs(tight.north - tight.south - 0.25) < 1e-9);
  assert.deepEqual(uncoveredBox(b, 0, 100, 100), b);
});

test("focusCenterLat: 고른 핀이 화면 y 비율 자리에 오게", () => {
  // 위 0.3 자리에 두려면 가운데는 핀보다 화면 0.2 만큼 아래(위도는 낮게)
  assert.ok(Math.abs(focusCenterLat(37.5, 38, 37, 0.3) - 37.3) < 1e-9);
  assert.equal(focusCenterLat(37.5, 38, 37, 0.5), 37.5);
});

test("groupOnScreen: 먼저 놓인 핀 둘레 칸 안이면 한 묶음", () => {
  const pts = [
    { item: "a", x: 0, y: 0 },
    { item: "b", x: 100, y: 50 },
    { item: "c", x: 130, y: 0 },
    { item: "d", x: 0, y: 80 },
  ];
  const groups = groupOnScreen(pts, 124, 72);
  assert.deepEqual(
    groups.map((g) => g.items),
    [["a", "b"], ["c"], ["d"]],
  );
  assert.deepEqual([groups[0].x, groups[0].y], [50, 25]);
  assert.deepEqual(groupOnScreen([], 10, 10), []);
});

test("appMapFilterFromSearch: 주소에서 알약 · 검색어 · 직종을 다시 읽는다(같은 이름은 첫 값)", () => {
  const f = appMapFilterFromSearch("?keyword=%EC%B9%B4%ED%8E%98&category=cook&hours=morning&hours=full&public=1&lat=37.5&lng=127", null);
  assert.equal(f.list.keyword, "카페");
  assert.deepEqual(f.list.category, ["cook"]);
  assert.equal(f.hours, "morning");
  assert.equal(f.publicOnly, true);
  // 주소 → 조건 → 주소가 서버와 같은 함수로 돌아온다
  assert.equal(appMapSearch(f, null), appMapSearch(resolveAppMapFilter({ keyword: "카페", category: "cook", hours: "morning", public: "1" }, null), null));
  assert.equal(appMapFilterFromSearch("", "seoul").list.region, "seoul");
});

test("morePages: 50건씩 나눠 받을 쪽, 덜 차면 멈춘다", () => {
  // 300건을 원하고 네모 안이 1000건: 50 · 100 · 150 · 200 · 250 에서 50건씩
  assert.deepEqual(
    morePages(300, 0, 50, 1000).map((p) => p.at),
    [50, 100, 150, 200, 250],
  );
  // 네모 안이 120건이면 50 · 100(20건)까지
  assert.deepEqual(morePages(300, 0, 50, 120), [
    { at: 50, size: 50 },
    { at: 100, size: 20 },
  ]);
  // 첫 쪽이 덜 찼으면 끝
  assert.deepEqual(morePages(300, 0, 37, 37), []);
  // 50건 이하를 원하면 한 번에
  assert.deepEqual(morePages(15, 0, 15, 900), []);
  // offset 이 있으면 남은 건수만큼
  assert.deepEqual(morePages(100, 960, 40, 1000), []);
  assert.deepEqual(morePages(100, 900, 50, 1000), [{ at: 50, size: 50 }]);
});

test("mergeById: 순서를 지키고 겹친 공고는 앞의 것만", () => {
  const a = [{ id: "1", v: 1 }, { id: "2", v: 2 }];
  const b = [{ id: "2", v: 9 }, { id: "3", v: 3 }];
  assert.deepEqual(mergeById(a, b), [{ id: "1", v: 1 }, { id: "2", v: 2 }, { id: "3", v: 3 }]);
});

test("clampMapBox · serverCellSpan: /api/jobs/map 이 실제로 쓰는 칸 크기", () => {
  assert.equal(clampMapBox({ west: 140, east: 141, south: 37, north: 38 }), null);
  assert.deepEqual(clampMapBox({ west: 120, east: 127, south: 37, north: 38 }), { west: 123.5, east: 127, south: 37, north: 38 });
  const box = { west: 127, east: 127.1, south: 37.4, north: 37.6 };
  // 보낸 칸이 크면 그대로
  assert.equal(serverCellSpan(box, 0.02), 0.02);
  // 너무 작으면 긴 변(위도 0.2) / 200 = 0.001 로 올린다
  assert.ok(Math.abs(serverCellSpan(box, 0.0001) - 0.001) < 1e-12);
  // 5도 넘게는 못 보낸다
  assert.equal(serverCellSpan({ west: 123.5, east: 132.5, south: 32.5, north: 39.5 }, 9), 5);
});

test("groupCellBox: DB 와 같은 floor 칸 경계로, 묶음 평균 자리가 든 칸", () => {
  const cell = 0.01;
  const b = groupCellBox(37.50734, 127.03311, cell, null);
  assert.ok(Math.abs(b.west - 127.03) < 1e-9 && Math.abs(b.east - 127.04) < 1e-9);
  assert.ok(Math.abs(b.south - 37.5) < 1e-9 && Math.abs(b.north - 37.51) < 1e-9);
  // 평균 자리 ± 칸 절반이 아니다(평균이 칸 가장자리 쪽이어도 칸 그대로)
  const edge = groupCellBox(37.5099, 127.0399, cell, null);
  assert.ok(Math.abs(edge.west - 127.03) < 1e-9 && Math.abs(edge.north - 37.51) < 1e-9);
  // 묶음을 센 네모 밖은 자른다
  const cut = groupCellBox(37.50734, 127.03311, cell, { west: 127.032, east: 127.2, south: 37.0, north: 37.505 + 0.004 });
  assert.ok(Math.abs(cut.west - 127.032) < 1e-9 && Math.abs(cut.north - 37.509) < 1e-9);
  assert.ok(Math.abs(cut.east - 127.04) < 1e-9);
});

test("countText: 상한에 걸리면 N건+, 0건에는 + 를 붙이지 않는다", () => {
  assert.equal(countText(1234, false), "1,234건");
  assert.equal(countText(12, true), "12건+");
  assert.equal(countText(0, true), "0건");
});
