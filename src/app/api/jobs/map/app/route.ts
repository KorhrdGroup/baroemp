import { isAppRequest } from "@/lib/app-shell/is-app";
import { resolveAppJobsFilter } from "@/lib/app-shell/app-jobs-view";
import { appMapServerFilter } from "@/lib/app-shell/app-job-map-view";
import { clampBbox, type Bbox } from "@/services/job-map.service";
import { APP_MAP_MAX_LIMIT, APP_MAP_MAX_OFFSET, loadAppMapJobs } from "@/features/app-ui/app-job-map-data";

/**
 * 앱 일자리 지도(features/app-ui/app-job-map.tsx)의 공고 줄(아래 판 · 고른 핀 · 근무시간/공공 일자리 화면 거르기). 읽기만, 손님도 부른다.
 * 핀 묶음은 웹 지도와 같은 /api/jobs/map 을 그대로 쓴다. 서버 액션은 한 번에 하나씩만 가서(지도 끌기 · 핀 누르기 · 찜이 서로 기다린다) GET 으로 둔다.
 *
 * GET /api/jobs/map/app?bbox=서경,남위,동경,북위&center=경도,위도&limit=15&offset=0
 *   + 지도 데이터가 거르는 조건(앱 일자리 목록과 같은 이름): keyword · category · beginner · closingSoon
 * → { jobs, total } — jobs 는 center 에서 가까운 순, total 은 네모 안 전체 건수. offset 이 상한(1000)을 넘으면 빈 목록.
 *
 * 앱 요청(UA "BaroJobApp")만 받는다. 회원별 값(찜 등)은 싣지 않아 웹 지도처럼 공용 캐시(s-maxage)에 잠깐 둔다.
 * 주소가 api/jobs/map 아래라 proxy.ts matcher 에서 빠진다(세션 쿠키가 캐시된 응답에 붙지 않는다).
 */

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_PARAM = 200;

function nums(value: string | null, count: number): number[] | null {
  if (!value || value.length > 120) return null;
  const parts = value.split(",").map(Number);
  return parts.length === count && parts.every(Number.isFinite) ? parts : null;
}

export async function GET(request: Request) {
  if (!(await isAppRequest())) return Response.json({ jobs: [], total: 0 }, { status: 404, headers: NO_STORE });
  const sp = new URL(request.url).searchParams;

  const b = nums(sp.get("bbox"), 4);
  const bbox: Bbox | null = b ? clampBbox({ minLng: b[0], minLat: b[1], maxLng: b[2], maxLat: b[3] }) : null;
  if (!bbox) return Response.json({ jobs: [], total: 0 }, { status: 400, headers: NO_STORE });
  // 가까운 순 기준점은 네모 안으로 자른다(엉뚱한 값이면 거리 계산이 넘친다)
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const c = nums(sp.get("center"), 2);
  const center = c
    ? { lng: clamp(c[0], bbox.minLng, bbox.maxLng), lat: clamp(c[1], bbox.minLat, bbox.maxLat) }
    : { lng: (bbox.minLng + bbox.maxLng) / 2, lat: (bbox.minLat + bbox.maxLat) / 2 };
  const limitRaw = Number(sp.get("limit"));
  // 넓은 네모(긴 변 0.5도 넘음 — 시 · 도 전체 이상)는 한 번(50건)만 받는다. 300건을 채우려면 DB 를 6번 부르는데,
  // 넓게 볼수록 매번 공고 전체를 세고 정렬해 느리다(전국 약 2초, 12/9 재리뷰). 화면은 받은 수가 전체보다 적으면 "N건+" · "지도를 크게 해 보세요"로 알린다
  const wide = Math.max(bbox.maxLng - bbox.minLng, bbox.maxLat - bbox.minLat) > 0.5;
  const limitCap = wide ? Math.min(APP_MAP_MAX_LIMIT, 50) : APP_MAP_MAX_LIMIT;
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(Math.floor(limitRaw), limitCap) : 20;
  const offsetRaw = Number(sp.get("offset") ?? 0);
  const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.floor(offsetRaw) : 0;

  const cache = { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" };
  // 상한을 넘는 쪽은 잘라 같은 쪽을 돌려주지 않고 비운다(화면은 빈 쪽이 오면 "더 보기"를 감춘다)
  if (offset > APP_MAP_MAX_OFFSET) return Response.json({ jobs: [], total: 0 }, { headers: cache });

  // 조건은 앱 일자리 목록과 같은 함수로 다시 읽는다: 검색어 다듬기(50자) · 아는 직종 묶음/6자리 코드만 · "1" 만 켬
  const raw = (k: string) => sp.get(k)?.slice(0, MAX_PARAM) ?? undefined;
  const filter = appMapServerFilter(
    resolveAppJobsFilter({ keyword: raw("keyword"), category: raw("category"), beginner: raw("beginner"), closingSoon: raw("closingSoon") }),
  );

  try {
    const data = await loadAppMapJobs({ filter, bbox, center, limit, offset });
    return Response.json(data, { headers: cache });
  } catch (error) {
    console.error("[api/jobs/map/app] 조회 실패", error);
    return Response.json({ error: "지도 공고를 불러오지 못했습니다." }, { status: 500, headers: NO_STORE });
  }
}
