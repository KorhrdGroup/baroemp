import { test } from "node:test";
import assert from "node:assert/strict";
import { installChannel, mergeByChannel, sumByPlatform, visitsByChannel } from "./channel-rows";
import { channelLabel, platformLabel } from "../../lib/stats/labels";

test("같은 이름의 경로는 합치고, 모름은 맨 아래", () => {
  const rows = mergeByChannel(
    [
      { channel: "(unknown)", members: 9 },
      { channel: "ig", members: 2 },
      { channel: "naver", members: 3 },
      { channel: "instagram", members: 4 },
    ],
    ["members"],
    "members",
  );
  assert.deepEqual(rows.map((r) => [r.label, r.members]), [
    ["인스타그램", 6],
    ["네이버", 3],
    [channelLabel("(unknown)"), 9],
  ]);
});

test("주소로 들어온 이상한 이름도 글자로 보인다", () => {
  assert.equal(channelLabel("constructor"), "constructor");
  assert.equal(channelLabel("__proto__"), "__proto__");
  assert.equal(channelLabel(""), "직접 들어옴");
  assert.equal(platformLabel("app_ios"), "아이폰 앱");
  assert.equal(platformLabel(null), "웹");
});

test("들어온 곳별 합계: 방문이 없는 곳도 0으로 나오고, 앱을 그냥 연 사람은 직접 들어옴과 따로", () => {
  const n = { glanced: 0, signups: 0, completed: 0, consultations: 0 };
  const rows = [
    { platform: "web", channel: "(direct)", visitors: 32, ...n, glanced: 27, signups: 1 },
    { platform: "web", channel: "google", visitors: 2, ...n },
    { platform: "app_android", channel: "(direct)", visitors: 5, ...n },
    { platform: "app_android", channel: "google", visitors: 1, ...n },
  ];
  assert.deepEqual(sumByPlatform(rows).map((r) => [r.platform, r.visitors, r.glanced, r.signups]), [
    ["web", 34, 27, 1],
    ["app_ios", 0, 0, 0],
    ["app_android", 6, 0, 0],
  ]);
  assert.deepEqual(visitsByChannel(rows).map((r) => [r.label, r.visitors, r.web, r.ios, r.android]), [
    ["직접 들어옴", 32, 32, 0, 0],
    ["앱을 바로 열음", 5, 0, 0, 5],
    ["구글", 3, 2, 0, 1],
  ]);
});

test("설치 링크 경로: 꼬리표 → 사이트를 본 브라우저 → 모름", () => {
  assert.equal(installChannel("homepage", undefined), "homepage");
  assert.equal(installChannel(null, "a1"), "(site)");
  assert.equal(installChannel(null, undefined), "(no-visit)");
});
