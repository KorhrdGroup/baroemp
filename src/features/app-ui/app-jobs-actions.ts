"use server";

import { isAppRequest } from "@/lib/app-shell/is-app";
import { resolveAppJobsFilter } from "@/lib/app-shell/app-jobs-view";
import { countAppJobs, loadAppJobsViewer } from "./app-jobs-data";

/*
  앱 일자리 목록 조건 판의 건수(확정안 FilterSheet "공고 N건 보기"). 화면은 주소 쿼리 문자열만 넘기고,
  조건은 여기서 첫 쪽과 같은 함수(resolveAppJobsFilter)로 다시 읽는다 — 희망 지역은 세션에서만 얻는다.
  앱 요청만 받는다(웹 · 바깥에서 부르면 0). 손님도 부른다(앱 손님도 목록을 본다). 읽기만 한다.
  "공고 더 보기"는 서버 액션이 아니라 주소 n(본 쪽 수)을 바꿔 페이지가 다시 그린다(app-jobs-screen.tsx).
*/

const QUERY_LIMIT = 2000;

function parse(search: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(String(search ?? "").slice(0, QUERY_LIMIT)));
}

/** 조건 판에서 고르는 중인 조건에 맞는 공고 수 */
export async function countAppJobsAction(search: string): Promise<number> {
  if (!(await isAppRequest())) return 0;
  const viewer = await loadAppJobsViewer();
  return countAppJobs(resolveAppJobsFilter(parse(search), viewer.defaultRegion));
}
