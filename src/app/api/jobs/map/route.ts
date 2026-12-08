import { clampBbox, getJobMapGroups, getJobMapList, type Bbox } from "@/services/job-map.service";
import type { JobMapFilter } from "@/features/jobs/map/job-map-types";

/**
 * 일자리 지도 데이터(/jobs/map 화면이 부른다). 로그인 없이 볼 수 있다 — 일자리 목록 첫 쪽과 같다.
 *
 * GET /api/jobs/map?bbox=서경,남위,동경,북위&cell=0.01&center=경도,위도&parts=groups,list&offset=0
 *   + 목록과 같은 조건: keyword · category · beginner · closingSoon
 * - groups: 네모를 cell(도) 칸으로 나눈 묶음(핀 · "○건")
 * - list: 네모 안 공고를 center 에서 가까운 순 20건 + 전체 건수(아래 판)
 */

const LIST_PAGE = 20;

function nums(value: string | null, count: number): number[] | null {
  if (!value) return null;
  const parts = value.split(",").map(Number);
  return parts.length === count && parts.every(Number.isFinite) ? parts : null;
}

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const b = nums(sp.get("bbox"), 4);
  const bbox: Bbox | null = b ? clampBbox({ minLng: b[0], minLat: b[1], maxLng: b[2], maxLat: b[3] }) : null;
  if (!bbox) return Response.json({ groups: [], jobs: [], total: 0 });

  const filter: JobMapFilter = {
    keyword: sp.get("keyword")?.slice(0, 50) || undefined,
    category: sp.get("category")?.slice(0, 200) || undefined,
    beginner: sp.get("beginner") ?? undefined,
    closingSoon: sp.get("closingSoon") ?? undefined,
  };
  const parts = new Set((sp.get("parts") ?? "groups,list").split(","));
  // 칸 크기는 네모 긴 변의 1/200 아래로 못 내린다 — 화면(폭 88px 칸)은 이보다 훨씬 크게 보내고,
  // 아주 작은 칸을 넓은 네모에 보내 공고 하나하나를 다 받아 가는 무거운 요청을 막는다.
  const minCell = Math.max(bbox.maxLng - bbox.minLng, bbox.maxLat - bbox.minLat) / 200;
  const cellRaw = Number(sp.get("cell"));
  const cell = Math.max(minCell, Number.isFinite(cellRaw) && cellRaw > 0 ? Math.min(cellRaw, 5) : 0.01);
  // 가까운 순 기준점은 네모 안으로 자른다(엉뚱한 값이면 거리 계산이 넘친다).
  const c = nums(sp.get("center"), 2);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const center = c
    ? { lng: clamp(c[0], bbox.minLng, bbox.maxLng), lat: clamp(c[1], bbox.minLat, bbox.maxLat) }
    : { lng: (bbox.minLng + bbox.maxLng) / 2, lat: (bbox.minLat + bbox.maxLat) / 2 };
  const offset = Math.max(0, Math.min(Number(sp.get("offset")) || 0, 1000));

  try {
    const [groups, list] = await Promise.all([
      parts.has("groups") ? getJobMapGroups(filter, bbox, cell) : Promise.resolve(null),
      parts.has("list") ? getJobMapList(filter, bbox, center, LIST_PAGE, offset) : Promise.resolve(null),
    ]);
    return Response.json(
      { groups: groups ?? undefined, jobs: list?.jobs, total: list?.total, pageSize: LIST_PAGE },
      // 같은 자리를 여러 사람이 볼 때 잠깐 재사용(공고는 하루 한 번 바뀐다). 브라우저는 따로 두지 않는다.
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
    );
  } catch (error) {
    console.error("[api/jobs/map] 조회 실패", error);
    return Response.json({ error: "지도 공고를 불러오지 못했습니다." }, { status: 500 });
  }
}
