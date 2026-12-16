import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeByChannel } from "./channel-rows";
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
