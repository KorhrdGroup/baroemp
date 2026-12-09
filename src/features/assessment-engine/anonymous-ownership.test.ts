import { test } from "node:test";
import assert from "node:assert/strict";
import { ownedByLookup } from "./session-lookup";

// 저장소는 메모리(mock) 구현을 쓴다 — 운영 DB 에 아무것도 쓰지 않는다.
process.env.DATA_SOURCE_MODE = "mock";

const MEMBER_A = "00000000-0000-0000-0000-00000000000a";
const MEMBER_B = "00000000-0000-0000-0000-00000000000b";

/*
 * 공용 PC: 회원 A 가 로그인한 채 진단하면 예전엔 세션에 브라우저 번호(anonymousId)도 같이 남았다.
 * A 가 로그아웃한 뒤 같은 브라우저의 비회원 · 다음 로그인 회원이 그 번호로 A 의 진단을 보거나 가져가면 안 된다.
 */
test("브라우저 번호로 찾을 때 회원 세션은 내 것이 아니다", () => {
  assert.equal(ownedByLookup({ userId: MEMBER_A }, {}), false);
  assert.equal(ownedByLookup({ userId: undefined }, {}), true);
  assert.equal(ownedByLookup({ userId: MEMBER_A }, { userId: MEMBER_A }), true);
});

test("비회원 기록 병합(대체 경로)은 주인 없는 행만 옮기고 다른 회원 행은 그대로 둔다", async () => {
  const { getAssessmentSessionRepository } = await import("@/lib/repositories");
  const repo = getAssessmentSessionRepository();
  const anon = `anon-own-${Date.now()}`;

  const memberSession = await repo.create({
    assessmentId: "a1",
    userId: MEMBER_A,
    anonymousId: anon,
    totalSteps: 10,
    currentSection: "basic",
  });
  const guestSession = await repo.create({ assessmentId: "a1", anonymousId: anon, totalSteps: 10, currentSection: "basic" });

  const linked = await repo.linkAnonymousToUser(anon, MEMBER_B);
  assert.equal(linked, 1);
  assert.equal((await repo.findById(memberSession.id))?.userId, MEMBER_A);
  assert.equal((await repo.findById(guestSession.id))?.userId, MEMBER_B);
});
