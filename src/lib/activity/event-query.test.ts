import { test } from "node:test";
import assert from "node:assert/strict";
import type { ActivityEvent } from "@/types";
import {
  applyActivityEventQuery,
  excludeUsersOrFilter,
  matchesActivityEventQuery,
  type EventQueryBuilder,
} from "./event-query";

/** 붙인 조건을 순서대로 적어 두는 가짜 쿼리 빌더. */
class RecordingBuilder implements EventQueryBuilder {
  calls: string[] = [];
  in(column: string, values: string[]) {
    this.calls.push(`in:${column}:${values.join("|")}`);
    return this;
  }
  gte(column: string, value: string) {
    this.calls.push(`gte:${column}:${value}`);
    return this;
  }
  not(column: string, operator: string, value: null) {
    this.calls.push(`not:${column}:${operator}:${value}`);
    return this;
  }
  or(filter: string) {
    this.calls.push(`or:${filter}`);
    return this;
  }
}

test("직원 · 테스트 계정을 빼도 비회원(user_id 없음) 기록은 남는다", () => {
  assert.equal(excludeUsersOrFilter(["u1", "u2", "u1", ""]), "user_id.is.null,user_id.not.in.(u1,u2)");
  assert.equal(excludeUsersOrFilter([]), null);
});

test("종류만 주면 종류 조건만 붙는다", () => {
  const b = new RecordingBuilder();
  applyActivityEventQuery(b, { eventTypes: ["job_detail_viewed"] });
  assert.deepEqual(b.calls, ["in:event_type:job_detail_viewed"]);
});

test("기간 · 회원만 · 직원 제외를 모두 붙인다", () => {
  const b = new RecordingBuilder();
  applyActivityEventQuery(
    b,
    { eventTypes: ["a", "b"], since: "2026-12-01T00:00:00.000Z", membersOnly: true, excludeNonMembers: true },
    ["staff-1"],
  );
  assert.deepEqual(b.calls, [
    "in:event_type:a|b",
    "gte:occurred_at:2026-12-01T00:00:00.000Z",
    "not:user_id:is:null",
    "or:user_id.is.null,user_id.not.in.(staff-1)",
  ]);
});

test("뺄 계정이 없으면 직원 제외 조건을 붙이지 않는다", () => {
  const b = new RecordingBuilder();
  applyActivityEventQuery(b, { eventTypes: ["a"], excludeNonMembers: true }, []);
  assert.deepEqual(b.calls, ["in:event_type:a"]);
});

function ev(partial: Partial<ActivityEvent>): ActivityEvent {
  return { id: "e", eventType: "job_detail_viewed", occurredAt: "2026-12-05T00:00:00.000Z", ...partial };
}

test("메모리 로거도 같은 조건으로 거른다", () => {
  const staff = new Set(["staff"]);
  const q = { eventTypes: ["job_detail_viewed"], since: "2026-12-01T00:00:00.000Z", excludeNonMembers: true };
  assert.equal(matchesActivityEventQuery(ev({ userId: "u1" }), q, staff), true);
  assert.equal(matchesActivityEventQuery(ev({ anonymousId: "anon" }), q, staff), true, "비회원은 남김");
  assert.equal(matchesActivityEventQuery(ev({ userId: "staff" }), q, staff), false, "직원 기록은 뺌");
  assert.equal(matchesActivityEventQuery(ev({ eventType: "job_bookmarked" }), q, staff), false, "다른 종류");
  assert.equal(matchesActivityEventQuery(ev({ occurredAt: "2026-11-30T23:59:59.000Z" }), q, staff), false, "기간 밖");
  assert.equal(matchesActivityEventQuery(ev({ anonymousId: "anon" }), { eventTypes: ["job_detail_viewed"], membersOnly: true }), false);
});
