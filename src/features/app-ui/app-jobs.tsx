import { after } from "next/server";
import { getUserJobBookmarkIdsAction } from "@/features/jobs/job-actions";
import { recordLocationUse } from "@/features/location-consent/location-consent.server";
import { appJobsPagesOf, appJobsRelaxations, resolveAppJobsFilter, type AppJobsFilter, type AppJobsSearchParams } from "@/lib/app-shell/app-jobs-view";
import type { GeoPoint } from "@/lib/app-shell/app-jobs-near";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { getPointAmounts, getPointsBadge } from "@/services/points.service";
import { AppJobsScreen, type AppJobsRelaxView } from "./app-jobs-screen";
import {
  countAppJobs,
  loadAppAssess,
  loadAppJobs,
  loadAppJobsViewer,
  loadAppNearJobs,
  loadCategoryCodeName,
  type AppJobsViewer,
  type AppNearInfo,
} from "./app-jobs-data";

/*
  앱 일자리 목록(확정안 ListFinal, 12/9 5차)의 서버 쪽. (site)/jobs/page.tsx 가 앱 요청일 때만 부른다 — 웹 목록 · GuestGate · 2쪽 로그인은 그대로 웹에만.
  앱은 손님도 목록을 본다(찜만 로그인 시트). 쪽 번호(page)는 쓰지 않고 "공고 더 보기"로 늘린다 —
  더 보기는 주소 n(본 쪽 수)을 바꾸고, 여기서 앞에서부터 n 쪽을 한 번에 받아 그린다(공고를 보고 뒤로 와도 늘린 목록 그대로).
  웹 목록에만 있는 것(맞춤 큐레이션 띠 · "자격 따면 열리는" 묶음 · 자격 배지 · 테스트 계정의 숨긴 사장님 공고)은 확정안에 없어 그리지 않는다.
*/

/**
 * 지도로 보기: 웹 /jobs 와 같은 주소(급여도 넘겨 지도가 알리고, "목록"이 뒤로 가기로 돌아오게 from=list).
 * 앱 목록의 근무 형태(work) · 정렬(sort)도 붙인다 — 지도가 지금은 읽지 않아도 해가 없고, 읽게 되면 같은 조건이 걸린다(지도 화면은 고치지 않는다).
 */
function mapHrefOf(sp: AppJobsSearchParams, filter: AppJobsFilter): string {
  const params = new URLSearchParams();
  // 검색어 · 직종은 목록이 다듬은 값으로(문법 글자를 뺀 검색어, 아는 직종만)
  if (filter.keyword) params.set("keyword", filter.keyword);
  if (filter.category.length) params.set("category", filter.category.join(","));
  for (const k of ["region", "sgg", "work", "beginner", "closingSoon", "direct", "pay", "payMin", "sort"] as const) {
    const v = sp[k];
    const value = Array.isArray(v) ? v[0] : v;
    if (value) params.set(k, value);
  }
  params.set("from", "list");
  return `/jobs/map?${params}`;
}

/** 0건일 때 보여 줄 "이렇게 바꾸면 있어요" 공고 수(12/11 피드백) */
const RELAX_PREVIEW = 6;

/**
 * 조건에 맞는 공고가 0건일 때: 조건을 하나씩 푼 건수를 세어(0건이 아닌 것만, 많은 차례로 셋) 권하고,
 * 맨 앞 것으로 찾은 공고 몇 건을 지금 정렬 그대로 미리 보인다. 어느 것을 풀어도 없으면 null(빈 화면 그대로).
 */
async function loadRelax(filter: AppJobsFilter, viewer: AppJobsViewer, here: GeoPoint | null, codeName?: string): Promise<AppJobsRelaxView | null> {
  const relax = appJobsRelaxations(filter, codeName);
  if (!relax.length) return null;
  const counts = await Promise.all(relax.map((r) => countAppJobs(r.filter).catch(() => 0)));
  const options = relax
    .map((r, i) => ({ ...r, count: counts[i] }))
    .filter((o) => o.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
  const top = options[0];
  if (!top) return null;
  const got = here ? await loadAppNearJobs(top.filter, here, 1, viewer.userId) : await loadAppJobs(top.filter, viewer, 1);
  return { options, rows: got.rows.slice(0, RELAX_PREVIEW) };
}

export async function AppJobs({ sp }: { sp: AppJobsSearchParams }) {
  const viewer = await loadAppJobsViewer();
  const asked = resolveAppJobsFilter(sp, viewer.defaultRegion);
  const pages = appJobsPagesOf(sp);
  /*
    "가까운"(sort=near)인데 위치 쿠키가 없거나 틀리면(하루가 지남 · 손으로 고침) 추천순으로 그리고, 화면이 위치를 다시 묻는다(askHere).
    허용하면 화면이 쿠키를 쓰고 다시 불러 가까운 순이 되고, 거절하면 주소에서 sort=near 를 지운다.
  */
  const here = asked.sort === "near" ? viewer.here : null;
  const askHere = asked.sort === "near" && !here;
  const filter: AppJobsFilter = askHere ? { ...asked, sort: "recommended" } : asked;
  /*
    위치 이용 · 제공사실 확인자료(위치정보법 제16조 제2항): 쿠키의 위치로 가까운 공고를 그릴 때 남긴다 — 좌표 없이 시각 · 회원(비회원 번호) · 용도만,
    하루 한 번(recordLocationUse). 응답을 늦추지 않게 보낸 뒤에.
  */
  if (here) {
    after(() => recordLocationUse({ userId: viewer.userId, anonymousId: viewer.anonymousId ?? null, purpose: "near_jobs" }));
  }
  const list: Promise<{ rows: Awaited<ReturnType<typeof loadAppJobs>>["rows"]; total: number; near?: AppNearInfo }> = here
    ? loadAppNearJobs(filter, here, pages, viewer.userId)
    : loadAppJobs(filter, viewer, pages);
  const [first, savedIds, assess, codeName] = await Promise.all([
    list,
    viewer.userId ? getUserJobBookmarkIdsAction() : Promise.resolve<string[]>([]),
    loadAppAssess(viewer),
    loadCategoryCodeName(filter),
  ]);
  const relax = first.total === 0 ? await loadRelax(filter, viewer, here, codeName).catch(() => null) : null;
  // 직업진단을 아직 안 한 회원: 카드에 "끝내면 ○P"를 적는다(12/10 피드백). 금액 · 인증 여부를 못 읽으면 포인트 말 없이
  let assessReward: { amount: number; verified: boolean } | null = null;
  if (assess === "none" && viewer.userId && (await pointsVisible())) {
    const [amounts, badge] = await Promise.all([getPointAmounts(), getPointsBadge(viewer.userId)]);
    const amount = amounts?.assessment;
    if (amount && badge) assessReward = { amount, verified: badge.verified };
  }
  return (
    <AppJobsScreen
      filter={filter}
      defaultRegion={viewer.defaultRegion}
      rows={first.rows}
      total={first.total}
      near={first.near ?? null}
      relax={relax}
      askHere={askHere}
      pages={pages}
      viewerId={viewer.userId}
      savedIds={savedIds}
      assess={assess}
      assessReward={assessReward}
      codeName={codeName}
      mapHref={mapHrefOf(sp, filter)}
    />
  );
}
