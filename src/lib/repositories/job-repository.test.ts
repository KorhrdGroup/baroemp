import { test } from "node:test";
import assert from "node:assert/strict";
import { selectMarketSample } from "./job-repository";
import type { Job } from "@/types";

function job(id: string, over: Partial<Job>): Job {
  return {
    id,
    title: id,
    companyName: "회사",
    jobCategory: "550102",
    region: "seoul",
    workType: "full_time",
    isBeginnerFriendly: false,
    preferredQualifications: [],
    tags: [],
    description: "",
    status: "published",
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...over,
  };
}

const since = "2026-09-10T00:00:00.000Z";

test("게시 중 공고를 최신순으로 먼저, 상한까지만", () => {
  const jobs = [
    job("a", { postedAt: "2026-12-01T00:00:00.000Z" }),
    job("b", { postedAt: "2026-12-05T00:00:00.000Z" }),
    job("c", { postedAt: "2026-12-03T00:00:00.000Z" }),
    job("closed", { isActive: false, postedAt: "2026-12-08T00:00:00.000Z" }),
  ];
  assert.deepEqual(
    selectMarketSample(jobs, { jobCategory: "550102", postedSince: since, limit: 2 }).map((j) => j.id),
    ["b", "c"],
  );
});

test("게시 중 공고가 모자라면 기간 안 마감 공고로 채우고, 기간 밖 마감 · 다른 직종은 뺀다", () => {
  const jobs = [
    job("active", { postedAt: "2026-11-01T00:00:00.000Z" }),
    job("closed-new", { isActive: false, postedAt: "2026-12-01T00:00:00.000Z" }),
    job("closed-old", { isActive: false, postedAt: "2026-08-01T00:00:00.000Z" }),
    job("closed-noposted", { isActive: false, postedAt: undefined, createdAt: "2026-10-01T00:00:00.000Z" }),
    job("other", { jobCategory: "231100", postedAt: "2026-12-02T00:00:00.000Z" }),
    job("hidden", { status: "hidden" as Job["status"], postedAt: "2026-12-02T00:00:00.000Z" }),
  ];
  assert.deepEqual(
    selectMarketSample(jobs, { jobCategory: "550102", postedSince: since, limit: 10 }).map((j) => j.id),
    ["active", "closed-new", "closed-noposted"],
  );
});

test("상한은 1~1000 으로 묶는다", () => {
  const jobs = Array.from({ length: 1005 }, (_, i) => job(`j${i}`, { postedAt: new Date(Date.UTC(2026, 10, 1) + i * 60_000).toISOString() }));
  assert.equal(selectMarketSample(jobs, { jobCategory: "550102", postedSince: since, limit: 5000 }).length, 1000);
  assert.equal(selectMarketSample(jobs, { jobCategory: "550102", postedSince: since, limit: 0 }).length, 1);
});
