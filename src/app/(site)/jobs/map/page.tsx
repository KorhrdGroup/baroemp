import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { REGION_LABELS } from "@/lib/labels";
import { JOB_CATEGORY_GROUPS, parseJobCategories } from "@/lib/jobs/job-category-groups";
import { findCareerProfileByUserId, getOccupationRepository } from "@/lib/repositories";
import { GuestGate } from "@/features/jobs/guest-gate";
import { SIGUNGU_BY_REGION } from "@/lib/regions/sigungu-list";
import { geocodeAddress } from "@/services/job-geocode.service";
import { JobMapScreen, type JobMapInitial } from "@/features/jobs/map/job-map-screen";
import { DEFAULT_CENTER, REGION_CENTERS, type JobMapFilter } from "@/features/jobs/map/job-map-types";
import type { Region } from "@/types";

export const metadata: Metadata = {
  title: "일자리 지도 | 한평생 바로취업",
};

/** 주소 값. 같은 이름이 두 번 오면 배열로 오므로 첫 값만 쓴다. */
type Param = string | string[] | undefined;

interface JobsMapSearchParams {
  keyword?: Param;
  category?: Param;
  beginner?: Param;
  closingSoon?: Param;
  /** 목록에서 고른 지역 — 지도는 처음 자리만 거기로 잡고, 그 뒤로는 보이는 네모가 지역을 대신한다. */
  region?: Param;
  sgg?: Param;
  /** 목록의 급여 조건 — 지도에는 걸리지 않아 알리기만 하고, "목록"으로 돌아갈 때 되살린다. */
  pay?: Param;
  payMin?: Param;
  /** 목록의 "사장님 직접만" — 지도에는 걸리지 않아 알리기만 하고, "목록"으로 돌아갈 때 되살린다. */
  direct?: Param;
  /** 지도가 스스로 적어 두는 마지막 자리(공고를 보고 뒤로 왔을 때 그대로). */
  lat?: Param;
  lng?: Param;
  level?: Param;
  /** 일자리 목록의 "지도" 단추로 왔으면 "list". */
  from?: Param;
}

const one = (v: Param): string | undefined => (Array.isArray(v) ? v[0] : v) || undefined;

const asRegion = (v: string | undefined): Region | undefined =>
  v && Object.hasOwn(REGION_CENTERS, v) ? (v as Region) : undefined;

/**
 * 시 · 군 · 구 가운데. 같은 구를 매번 카카오에 묻지 않게 서버에 잠깐 기억한다.
 * 시 · 군 · 구 목록에 있는 이름만 묻는다 — 아무 글자나 넣어 카카오 하루 한도를 쓰게 하지 못하게(그래서 기억도 목록 크기를 넘지 않는다).
 */
const sggCenterCache = new Map<string, { lat: number; lng: number } | null>();

async function sigunguCenter(region: Region, sgg: string): Promise<{ lat: number; lng: number } | null> {
  if (!SIGUNGU_BY_REGION[region]?.includes(sgg)) return null;
  const query = `${REGION_LABELS[region]} ${sgg}`;
  if (sggCenterCache.has(query)) return sggCenterCache.get(query) ?? null;
  const key = process.env.KAKAO_REST_API_KEY?.trim();
  if (!key) return null;
  try {
    const r = await geocodeAddress(query, key);
    const value = r.status === "ok" ? { lat: r.lat, lng: r.lng } : null;
    sggCenterCache.set(query, value);
    return value;
  } catch {
    return null; // 카카오가 잠깐 안 되면 시 · 도 가운데로 연다(기억하지 않고 다음에 다시).
  }
}

async function initialView(sp: JobsMapSearchParams, user: { id: string } | null): Promise<JobMapInitial> {
  const lat = Number(one(sp.lat));
  const lng = Number(one(sp.lng));
  const level = Number(one(sp.level));
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat > 32 && lat < 39.5 && lng > 123.5 && lng < 132.5) {
    return { lat, lng, level: Number.isInteger(level) && level >= 1 && level <= 13 ? level : 6, isDefault: false };
  }

  // 목록에서 고른 지역 → 없으면 회원 희망 지역(목록 화면과 같은 기본값). "지역 전체"(all)면 단서 없음.
  const regionParam = one(sp.region);
  let region = asRegion(regionParam);
  if (!region && regionParam !== "all") {
    const profile = user ? await findCareerProfileByUserId(user.id).catch(() => null) : null;
    region = asRegion(profile?.region ?? undefined);
  }
  if (!region) return { ...DEFAULT_CENTER, isDefault: true };

  const firstSgg = one(sp.sgg)?.split(",").find(Boolean);
  if (firstSgg) {
    const c = await sigunguCenter(region, firstSgg);
    if (c) return { ...c, level: 6, isDefault: false };
  }
  return { ...REGION_CENTERS[region], isDefault: false };
}

export default async function JobsMapPage({ searchParams }: { searchParams: Promise<JobsMapSearchParams> }) {
  const sp = await searchParams;
  const filter: JobMapFilter = {
    keyword: one(sp.keyword)?.slice(0, 50),
    category: one(sp.category)?.slice(0, 200),
    beginner: one(sp.beginner) === "1" ? "1" : undefined,
    closingSoon: one(sp.closingSoon) === "1" ? "1" : undefined,
  };
  const user = await getCurrentUser();
  const initial = await initialView(sp, user);

  // 직업진단에서 넘어온 6자리 직종 코드는 칩 목록에 없다 — 목록 화면처럼 직업 이름을 찾아 칩에 붙인다.
  const known = new Set(JOB_CATEGORY_GROUPS.map((g) => g.key));
  const extraCodes = parseJobCategories(filter.category).filter((c) => !known.has(c));
  const categoryNames: Record<string, string> = {};
  if (extraCodes.length) {
    const occupations = await getOccupationRepository()
      .findAll()
      .catch(() => []);
    for (const code of extraCodes) {
      const name = occupations.find((o) => o.jobCategoryCode === code)?.name;
      if (name) categoryNames[code] = name;
    }
  }

  // 지도에서 "목록"으로 갈 때 지도에 걸리지 않는 목록 조건(지역 · 급여 · 사장님 직접만)은 처음 값 그대로 되살린다.
  const listExtra: Record<string, string> = {};
  for (const k of ["region", "sgg", "pay", "payMin", "direct"] as const) {
    const v = one(sp[k]);
    if (v) listExtra[k] = v.slice(0, 200);
  }

  /*
    비로그인도 지도 · 아래 목록은 둘러볼 수 있다. 공고를 열 때만 일자리 목록과 같은 가입 안내 창을 띄운다
    (곧장 로그인 화면으로 보내면 대부분 떠난다).
  */
  return (
    <GuestGate active={!user} next="/jobs/map">
    <JobMapScreen
      initial={initial}
      initialFilter={filter}
      listExtra={listExtra}
      fromList={one(sp.from) === "list"}
      categoryNames={categoryNames}
      initialNotice={
        listExtra.pay || listExtra.direct
          ? `${[listExtra.pay && "급여 조건", listExtra.direct && "사장님 직접 공고"].filter(Boolean).join(" · ")} 거르기는 지도에 적용되지 않아요. 목록으로 돌아가면 다시 걸려요.`
          : undefined
      }
    />
    </GuestGate>
  );
}
