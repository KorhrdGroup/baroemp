/**
 * 구직자의 사장님 차단(user_blocked_businesses, 0120) — 순수 거르기. 설계 4-2.
 * 검색 DB 함수는 그대로 두고, 서비스가 받은 공고에서 차단한 사업자의 공고만 뺀다.
 */

/** 차단한 사업자의 공고를 뺀다. 차단이 없으면 같은 배열을 그대로 돌려준다(복사하지 않음). */
export function withoutBlockedBusinesses<T extends { employerBusinessId?: string | null }>(
  jobs: T[],
  blocked: ReadonlySet<string>,
): T[] {
  if (blocked.size === 0) return jobs;
  return jobs.filter((j) => !j.employerBusinessId || !blocked.has(j.employerBusinessId));
}

/** 이 공고가 차단한 사업자의 공고인지 */
export function isBlockedJob(job: { employerBusinessId?: string | null }, blocked: ReadonlySet<string>): boolean {
  return Boolean(job.employerBusinessId && blocked.has(job.employerBusinessId));
}
