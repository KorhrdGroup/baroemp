import { test } from "node:test";
import assert from "node:assert/strict";
import { activitySinceIso, activityTitle, activityWhen, countDedupedActivity, dedupeRecentActivity, type ActivityEventRow } from "./activity-view";

const row = (event_type: string, entity_id: string | null, occurred_at: string): ActivityEventRow => ({ event_type, entity_id, occurred_at });

test("같은 일 · 같은 대상은 한 번만, 가장 최근 줄이 남고 새것이 위", () => {
  const rows = [
    row("job_bookmarked", "j1", "2026-12-07T01:00:00Z"),
    row("job_bookmarked", "j1", "2026-12-08T01:00:00Z"),
    row("job_apply_clicked", "j1", "2026-12-06T01:00:00Z"),
    row("job_application_reported", "j1", "2026-12-08T03:00:00Z"),
    row("resume_created", "r1", "2026-12-05T01:00:00Z"),
    row("resume_completed", "r1", "2026-12-05T02:00:00Z"),
    row("assessment_completed", null, "2026-12-04T00:00:00Z"),
  ];
  const list = dedupeRecentActivity(rows);
  assert.deepEqual(
    list.map((r) => `${r.event_type}:${r.occurred_at.slice(5, 13)}`),
    ["job_application_reported:12-08T03", "job_bookmarked:12-08T01", "resume_completed:12-05T02", "assessment_completed:12-04T00"],
  );
  // 홈 숫자와 목록 줄 수가 같다
  assert.equal(countDedupedActivity(rows), list.length);
});

test("다른 공고면 따로 센다", () => {
  const rows = [row("job_bookmarked", "j1", "2026-12-08T01:00:00Z"), row("job_bookmarked", "j2", "2026-12-08T02:00:00Z")];
  assert.equal(countDedupedActivity(rows), 2);
  assert.equal(countDedupedActivity([]), 0);
});

test("줄 제목: 아는 기록은 짧은 말, 모르면 구직활동", () => {
  assert.equal(activityTitle("job_apply_clicked"), "공고에 지원");
  assert.equal(activityTitle("assessment_completed"), "직업진단 완료");
  assert.equal(activityTitle("unknown"), "구직활동");
});

test("날짜: 한국 날짜로 오늘 · 어제 · n일 전", () => {
  const now = new Date("2026-12-09T03:00:00Z"); // 한국 12/9 12시
  assert.equal(activityWhen("2026-12-08T15:30:00Z", now), "오늘"); // 한국 12/9 00:30
  assert.equal(activityWhen("2026-12-08T14:59:00Z", now), "어제"); // 한국 12/8 23:59
  assert.equal(activityWhen("2026-12-06T03:00:00Z", now), "3일 전");
  assert.equal(activityWhen("2026-12-02T03:00:00Z", now), "7일 전");
  assert.equal(activityWhen("2026-11-20T03:00:00Z", now), "1주 전");
});

test("7일 창", () => {
  assert.equal(activitySinceIso(Date.parse("2026-12-09T00:00:00Z")), "2026-12-02T00:00:00.000Z");
});
