import { test } from "node:test";
import assert from "node:assert/strict";
import { pageOfRestricted } from "./admin-user-list.service";

const candidates = ["u5", "u4", "u3", "u2", "u1"].map((id) => ({ id })); // 가입 최신순

test("거르기에 남은 회원만 가입 최신순 그대로 쪽을 나눈다", () => {
  const restricted = ["u1", "u2", "u4", "u5", "not-a-candidate"];
  assert.deepEqual(pageOfRestricted(candidates, restricted, 0, 2), { ids: ["u5", "u4"], total: 4 });
  assert.deepEqual(pageOfRestricted(candidates, restricted, 2, 2), { ids: ["u2", "u1"], total: 4 });
  assert.deepEqual(pageOfRestricted(candidates, restricted, 4, 2), { ids: [], total: 4 });
});

test("기본 조건(테스트 숨김 · 검색어)에서 빠진 회원은 거르기에 있어도 안 나온다", () => {
  assert.deepEqual(pageOfRestricted([{ id: "u1" }], ["u1", "u2"], 0, 20), { ids: ["u1"], total: 1 });
});
