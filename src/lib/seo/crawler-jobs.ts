import { isLinkBot } from "@/lib/acquisition/store-links";

/** 자리표시 화면(loading.tsx) 없이 일자리 목록을 그리는 안쪽 주소. src/app/(site)/jobs-crawler/page.tsx */
export const CRAWLER_JOBS_PATH = "/jobs-crawler";

/**
 * 일자리 목록 요청을 로봇용 주소로 돌릴지 정한다(proxy.ts).
 * - 로봇이 /jobs 를 열면: 주소는 그대로 두고 안쪽 주소의 화면을 준다(rewrite).
 * - 누구든 안쪽 주소를 직접 열면: /jobs 로 보낸다(redirect).
 */
export function crawlerJobsRoute(
  pathname: string,
  userAgent: string | null,
): { type: "rewrite" | "redirect"; pathname: string } | null {
  if (pathname === CRAWLER_JOBS_PATH) return { type: "redirect", pathname: "/jobs" };
  // User-Agent 가 아예 없는 요청은 로봇인지 알 수 없어 원래 화면을 준다.
  if (pathname === "/jobs" && userAgent && isLinkBot(userAgent)) return { type: "rewrite", pathname: CRAWLER_JOBS_PATH };
  return null;
}
