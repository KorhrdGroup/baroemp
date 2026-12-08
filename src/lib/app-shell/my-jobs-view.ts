/*
  앱 찜 · 지원 · 최근 본 공고(확정안 my.tsx MyJobs, 12/8 3차)의 순수 계산. 앱 마이 세 칸의 수와 목록 화면이 같은 함수로 거른다
  (2차 리뷰: 마이 "지원" 수가 지워진 공고까지 세어 목록과 어긋났다). 서버 · 화면 어디서나 부를 수 있게 바깥 모듈을 가져오지 않는다.
  테스트: my-jobs-view.test.ts (node --import tsx --test)
*/

/** 최근 본 공고를 보는 기간. 확정안 "최근 본 공고"에 기간 기준이 없어 한 달로 정했다(2차). 마이 수와 최근 본 목록이 같은 기준을 쓴다 */
export const RECENT_VIEW_DAYS = 30;
/** 최근 본 공고 목록 · 수에 넣는 공고 수(서로 다른 공고, 최근 본 순). 수도 이 안에서 센다(목록과 같게) */
export const RECENT_VIEW_LIST_LIMIT = 50;

export const MY_JOBS_TABS = [
  { id: "saved", label: "찜한 공고" },
  { id: "applied", label: "지원한 공고" },
  { id: "viewed", label: "최근 본 공고" },
] as const;
export type MyJobsTab = (typeof MY_JOBS_TABS)[number]["id"];

/** 주소의 ?tab= 값. 모르는 값이면 찜 탭 */
export function parseMyJobsTab(value: string | undefined | null): MyJobsTab {
  return MY_JOBS_TABS.some((t) => t.id === value) ? (value as MyJobsTab) : "saved";
}

/** 회원이 직접 표시하는 지원 단계(job_applications.status) — types/job-application.ts 와 같은 세 값 */
export type SelfApplyStage = "applied" | "interview" | "hired";
export const APP_APPLY_STAGES: SelfApplyStage[] = ["applied", "interview", "hired"];
/** 확정안 단계 칸 이름(웹은 "지원 완료 · 면접 진행 · 취업 성공" 그대로) */
export const APP_APPLY_STAGE_LABELS: Record<SelfApplyStage, string> = {
  applied: "지원했어요",
  interview: "면접 봤어요",
  hired: "합격했어요",
};

/** 사장님 보드 직접 지원 상태 → 회원에게 보일 말(웹 마이 "지원한 공고"와 같은 말). 이 상태는 사장님이 바꾼다 */
const DIRECT_STATUS_LABELS: Record<string, string> = {
  submitted: "접수",
  viewed: "사장님이 이력서를 봤어요",
  contacted: "연락함",
  hired: "합격",
  rejected: "불합격",
};
export function directStatusLabel(status: string): string {
  return Object.hasOwn(DIRECT_STATUS_LABELS, status) ? DIRECT_STATUS_LABELS[status] : "";
}

/** 최근 본 공고: 새것부터 온 공고 번호에서 처음 나온 순서대로 서로 다른 것만, limit 개까지. 번호 없는 기록은 뺀다 */
export function distinctInOrder(ids: (string | null | undefined)[], limit: number): string[] {
  const seen = new Set<string>();
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (seen.size >= limit) break;
  }
  return [...seen];
}

export interface AppliedEntry {
  jobId: string;
  /** 지원한 때(목록 순서 · 날짜 표시). 둘 다 있으면 먼저 남은 기록 */
  at: string;
  /** 회원이 표시한 단계(job_applications). 없으면 null */
  stage: SelfApplyStage | null;
  /** 사장님 보드 직접 지원 상태(취소한 것은 없는 것으로). 있으면 단계는 사장님이 정한다 */
  direct: string | null;
}

/**
 * 지원한 공고: 회원이 직접 표시한 지원(job_applications)과 사장님 보드 직접 지원(direct_applications)을 공고마다 한 줄로.
 * 직접 지원은 job_applications 에도 함께 남지만(direct-application.service), 예전 기록 · 실패로 한쪽에만 있어도 넣는다.
 * 취소한 직접 지원은 직접 지원이 아닌 것으로 본다(웹 마이와 같게. 표시한 지원이 있으면 그 줄만 남는다). 새것부터.
 */
export function mergeApplied(
  applications: { jobId: string; status: SelfApplyStage; createdAt: string }[],
  direct: { jobId: string; status: string; createdAt: string }[],
): AppliedEntry[] {
  const byJob = new Map<string, AppliedEntry>();
  for (const a of applications) byJob.set(a.jobId, { jobId: a.jobId, at: a.createdAt, stage: a.status, direct: null });
  for (const d of direct) {
    if (d.status === "cancelled") continue;
    const prev = byJob.get(d.jobId);
    byJob.set(d.jobId, {
      jobId: d.jobId,
      at: prev && prev.at < d.createdAt ? prev.at : d.createdAt,
      stage: prev?.stage ?? null,
      direct: d.status,
    });
  }
  return [...byJob.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/**
 * 목록 · 수에 넣을 공고인지. 공고가 지워졌으면(없음) 빼고, 찜 · 최근 본은 숨긴 공고도 뺀다(웹 찜 목록과 같게, 열어도 볼 수 없다).
 * 지원한 공고는 숨겨져도 남긴다(웹 마이와 같게 — 지원 기록은 회원의 것). 화면은 숨긴 공고를 "숨겨진 공고"로 링크 없이 보인다.
 */
export function listableJob(tab: MyJobsTab, job: { hidden: boolean } | null | undefined): boolean {
  if (!job) return false;
  return tab === "applied" || !job.hidden;
}

/** 마감까지 남은 날(공고 카드 daysLeft 와 같은 셈). 마감일이 없으면 null */
export function daysLeftUntil(deadline: string | null | undefined, now: number = Date.now()): number | null {
  if (!deadline) return null;
  return Math.ceil((new Date(deadline).getTime() - now) / 86_400_000);
}
