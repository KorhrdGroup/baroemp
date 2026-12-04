import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/**
 * 공고 좌표 채우기 (일자리 지도용, DB 0110).
 *
 * 공고에는 근무지 주소만 있어 카카오 주소 검색 API(KAKAO_REST_API_KEY)로 위도 · 경도를 구한다.
 * 같은 주소는 한 번만 묻고 job_geocodes 에 남긴다.
 *  - 못 찾은 주소는 not_found(30일 뒤 다시 물음), 카카오 오류는 error(하루 뒤 다시 물음)로 남겨
 *    같은 주소를 배치마다 되풀이해 묻지 않는다.
 * 한 번 부를 때 주소 limit 개까지, 시간 budgetMs 안에서만 처리하고, 남았으면 hasMore 로 알려 크론 · 스크립트가 이어 부른다.
 * 받은 결과는 100개마다 저장해 도중에 끊겨도(크론 시간 초과 등) 그때까지 물은 것은 남는다.
 * 크론과 로컬 스크립트가 동시에 돌지 않게 DB 에 자리를 맡고(claim_geocode_lease) 시작한다.
 *
 * 이 파일은 "server-only" 를 붙이지 않는다 — 처음 전량 채우기를 로컬 스크립트(scripts/geocode-jobs.ts)로도 돌리기 위해서.
 * 서버 키(service_role · 카카오 REST 키)를 쓰므로 화면(client) 코드에서 불러오면 안 된다.
 */

const KAKAO_ADDRESS_URL = "https://dapi.kakao.com/v2/local/search/address.json";
/** 카카오 한 번 묻기 시간 제한 */
const REQUEST_TIMEOUT_MS = 5000;
/** 이만큼 연달아 실패(카카오 장애 등)하면 배치를 멈춘다 — 장애 중에 주소를 줄줄이 error 로 남기지 않게. */
const MAX_CONSECUTIVE_FAILURES = 20;
/** 못 찾음이 이만큼 연달아 나오면 멈춘다 — 카카오 응답이 이상할 때 주소를 줄줄이 not_found(30일)로 묶지 않게. */
const MAX_CONSECUTIVE_NOT_FOUND = 100;
/** 이만큼 모이면 중간 저장 */
const SAVE_EVERY = 100;

export type GeocodeHit = { lat: number; lng: number; matchType: string | null };
export type GeocodeResult = ({ status: "ok" } & GeocodeHit) | { status: "not_found" };

/** 카카오 쪽에서 더 부르면 안 되는 상태(키 문제 · 한도 초과). 배치를 멈춘다. */
export class GeocodeStopError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 주소 뒤에 붙은 층 · 호 · 건물 이름을 떼어 도로명 + 건물번호까지만 남긴다.
 * "서울특별시 강동구 천호대로176길 10 2층" → "서울특별시 강동구 천호대로176길 10"
 * 지번 주소("… 봉암동 471-9")도 번지까지 남긴다.
 */
export function trimAddress(address: string): string | null {
  const road = address.match(/^(.*?(?:로|길)\s*\d+(?:-\d+)?)(?=\s|,|\(|$)/);
  if (road && road[1].trim() !== address.trim()) return road[1].trim();
  const lot = address.match(/^(.*?(?:동|리|가)\s*(?:산\s*)?\d+(?:-\d+)?)(?=\s|,|\(|$)/);
  if (lot && lot[1].trim() !== address.trim()) return lot[1].trim();
  return null;
}

/** 카카오 응답 본문에서 좌표를 꺼낸다. 없거나 한국 범위 밖이면 null. */
export function parseKakaoAddress(body: unknown): GeocodeHit | null {
  const doc = (body as { documents?: { x?: string; y?: string; address_type?: string }[] } | null)?.documents?.[0];
  const lng = Number(doc?.x);
  const lat = Number(doc?.y);
  // 한국 범위 밖이면 잘못 잡힌 것으로 본다.
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 32 || lat > 39.5 || lng < 124 || lng > 132.5) return null;
  return { lat, lng, matchType: doc?.address_type ?? null };
}

/**
 * 카카오 오류 응답을 나눈다.
 * - stop: 키 · 권한 문제(401 · 403) — 더 물어도 소용없다.
 * - throttle: 호출 한도 초과. 카카오 로컬 API 는 한도 초과를 429 가 아니라 400 + code -10 으로 줄 수 있어 본문으로도 본다.
 * - error: 그 밖(5xx · 정체를 모르는 400 등) — error 로 남겨 하루 뒤 다시 묻는다. "못 찾음"으로 보지 않는다.
 */
export type KakaoErrorKind = "stop" | "throttle" | "error";
export function classifyKakaoError(status: number, body: string): KakaoErrorKind {
  if (status === 401 || status === 403) return "stop";
  if (status === 429) return "throttle";
  // 본문은 400 일 때만, 한도 초과를 뜻하는 좁은 문구로만 본다("query length exceeds limit" 같은 입력 오류를 한도로 오인하지 않게).
  if (status === 400 && /"code"\s*:\s*-10\b|RequestThrottled|limit has been exceeded/i.test(body)) return "throttle";
  return "error";
}

async function askKakao(query: string, key: string): Promise<GeocodeHit | null> {
  const url = `${KAKAO_ADDRESS_URL}?query=${encodeURIComponent(query)}&size=1`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `KakaoAK ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.ok) return parseKakaoAddress(await res.json());
    const body = await res.text().catch(() => "");
    const kind = classifyKakaoError(res.status, body);
    if (kind === "stop") throw new GeocodeStopError(`카카오 주소 검색 권한 오류(HTTP ${res.status})`);
    if (kind === "throttle") {
      // 초당 제한이면 잠깐 쉬면 풀린다. 한 번 더 막히면 하루 한도로 보고 멈춘다.
      if (attempt === 0) {
        await sleep(1500);
        continue;
      }
      throw new GeocodeStopError(`카카오 주소 검색 한도 초과(HTTP ${res.status}) ${body.slice(0, 200)}`);
    }
    throw new Error(`카카오 주소 검색 실패(HTTP ${res.status}) ${body.slice(0, 200)}`);
  }
}

/** 주소 하나의 좌표. 통째로 못 찾으면 층 · 건물 이름을 뗀 주소로 한 번 더 묻는다. */
export async function geocodeAddress(address: string, key: string): Promise<GeocodeResult> {
  const first = await askKakao(address, key);
  if (first) return { status: "ok", ...first };
  const trimmed = trimAddress(address);
  if (trimmed) {
    const second = await askKakao(trimmed, key);
    if (second) return { status: "ok", ...second };
  }
  return { status: "not_found" };
}

export interface GeocodeJobsSummary {
  /** 이번에 카카오에 물은 주소 수 */
  asked: number;
  ok: number;
  notFound: number;
  /** 카카오 오류(네트워크 · 5xx · 시간 초과)로 error 로 남긴 주소 수 — 하루 뒤 다시 묻는다 */
  failed: number;
  /** 좌표가 새로 채워진 공고 수 */
  filled: number;
  hasMore: boolean;
  /** 키 문제 · 한도 초과 · 연속 실패로 멈췄으면 그 이유 */
  stopped?: string;
  /** 다른 실행(크론 · 스크립트)이 돌고 있어 이번엔 아무것도 안 했음 */
  busy?: boolean;
}

type CacheRow = {
  address: string;
  lat: number | null;
  lng: number | null;
  status: "ok" | "not_found" | "error";
  match_type: string | null;
  geocoded_at: string;
};

/**
 * 좌표 없는 지금 보이는 공고의 주소를 limit 개까지(budgetMs 안에서) 물어 채운다.
 * concurrency 만큼 동시에 묻는다(카카오 초당 제한에 걸리지 않게 작게).
 */
export async function geocodeJobs(
  opts: { limit?: number; concurrency?: number; budgetMs?: number } = {},
): Promise<GeocodeJobsSummary> {
  const limit = Math.max(1, Math.min(opts.limit ?? 400, 5000));
  const concurrency = Math.max(1, Math.min(opts.concurrency ?? 4, 8));
  const budgetMs = Math.max(10_000, Math.min(opts.budgetMs ?? 240_000, 600_000));
  const deadline = Date.now() + budgetMs;
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");
  const key = process.env.KAKAO_REST_API_KEY?.trim();
  if (!key) throw new Error("KAKAO_REST_API_KEY 가 없습니다.");

  // 0) 자리 맡기 — 시간 예산 + 여유 60초. 죽어도 그 뒤엔 자동으로 풀린다.
  const lease = await admin.rpc("claim_geocode_lease", { p_seconds: Math.ceil(budgetMs / 1000) + 60 });
  if (lease.error) throw new Error(`좌표 작업 자리 맡기 실패: ${lease.error.message}`);
  const token = lease.data as string | null;
  if (!token) return { asked: 0, ok: 0, notFound: 0, failed: 0, filled: 0, hasMore: false, busy: true };

  try {
    // 1) 이미 아는 주소의 새 공고부터 채운다(카카오에 묻지 않음).
    let filled = await fillFromCache(admin, deadline);

    // 2) 아직 안 물은 주소
    const { data: pending, error } = await admin.rpc("pending_geocode_addresses", { p_limit: limit });
    if (error) throw new Error(`좌표 대기 주소 조회 실패: ${error.message}`);
    const addresses = ((pending ?? []) as { address: string }[]).map((r) => r.address);

    // 3) 묻고 100개마다 저장한다. 저장은 한 줄로 차례차례(동시에 겹치지 않게).
    let ok = 0;
    let notFound = 0;
    let failed = 0;
    let consecutiveFailures = 0;
    let consecutiveNotFound = 0;
    let stopped: string | undefined;
    let saveError: unknown;
    let buffer: CacheRow[] = [];
    let saving: Promise<void> = Promise.resolve();
    const flush = () => {
      if (buffer.length === 0) return saving;
      const batch = buffer;
      buffer = [];
      saving = saving
        .then(async () => {
          if (saveError) return;
          const { error: upErr } = await admin.from("job_geocodes").upsert(batch, { onConflict: "address" });
          if (upErr) throw new Error(`좌표 저장 실패: ${upErr.message}`);
        })
        .catch((e) => {
          saveError ??= e;
        });
      return saving;
    };

    let next = 0;
    const worker = async () => {
      while (!stopped && !saveError && next < addresses.length && Date.now() < deadline) {
        const address = addresses[next++];
        const geocoded_at = new Date().toISOString();
        try {
          const r = await geocodeAddress(address, key);
          consecutiveFailures = 0;
          if (r.status === "ok") {
            consecutiveNotFound = 0;
            ok++;
            buffer.push({ address, lat: r.lat, lng: r.lng, status: "ok", match_type: r.matchType, geocoded_at });
          } else {
            notFound++;
            buffer.push({ address, lat: null, lng: null, status: "not_found", match_type: null, geocoded_at });
            if (++consecutiveNotFound >= MAX_CONSECUTIVE_NOT_FOUND) {
              stopped = `못 찾음이 ${MAX_CONSECUTIVE_NOT_FOUND}번 이어져 멈춤(카카오 응답 확인 필요)`;
            }
          }
        } catch (e) {
          if (e instanceof GeocodeStopError) {
            stopped = e.message;
            continue;
          }
          failed++;
          buffer.push({ address, lat: null, lng: null, status: "error", match_type: null, geocoded_at });
          if (++consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
            stopped = `카카오 응답 실패가 ${MAX_CONSECUTIVE_FAILURES}번 이어져 멈춤(마지막: ${e instanceof Error ? e.message : String(e)})`;
          }
        }
        if (buffer.length >= SAVE_EVERY) void flush();
      }
    };
    await Promise.all(Array.from({ length: concurrency }, worker));
    await flush();
    if (saveError) throw saveError;

    // 4) 공고에 채운다.
    // 묻기가 예산을 다 써도 채우기에 30초는 준다(예산 240초 + 30초 < 크론 300초 · 자리 기한 예산+60초).
    if (ok > 0) filled += await fillFromCache(admin, deadline + 30_000);

    return {
      asked: ok + notFound + failed,
      ok,
      notFound,
      failed,
      filled,
      // 시간이 다 돼 못 물은 주소가 남았거나, 한 배치를 가득 채웠으면 더 남았을 수 있다. 멈췄으면 다음 실행에 넘긴다.
      hasMore: !stopped && (next < addresses.length || addresses.length >= limit),
      stopped,
    };
  } finally {
    // rpc 는 실패해도 throw 하지 않는다. 못 풀면 기한(예산+60초)까지 다른 실행이 busy 로 쉬니 오류로 남긴다.
    const released = await admin.rpc("release_geocode_lease", { p_token: token });
    if (released.error) console.error(`[geocode] 좌표 작업 자리 풀기 실패: ${released.error.message}`);
  }
}

/** 한 번에 채우는 공고 수. jobs 는 인덱스가 많아 한 행 약 4ms — 300건이면 1~2초로 서버 제한(8초) 안에 든다(DB 0111). */
const FILL_CHUNK = 300;
/** 제한 시간에 걸려 줄일 때의 바닥 */
const FILL_MIN_CHUNK = 50;

/** 한 번 부를 때 채우기 되풀이 상한(300 × 500 = 15만 건). ok 인데 좌표가 빈 캐시 줄 같은 이상 데이터로 끝없이 돌지 않게. */
const FILL_MAX_ROUNDS = 500;

/**
 * 캐시 좌표로 공고를 FILL_CHUNK 건씩 나눠, 더 채울 게 없을 때까지 채운다. 채운 공고 수를 돌려준다.
 * untilMs 를 넘기면 그 시각이 지난 뒤엔 멈춘다(크론 300초 제한에 잘리지 않게). 남은 공고는 다음 실행의 첫 채우기가 마저 채운다.
 */
async function fillFromCache(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  untilMs = Infinity,
): Promise<number> {
  let total = 0;
  let chunk = FILL_CHUNK;
  for (let round = 0; round < FILL_MAX_ROUNDS && Date.now() < untilMs; round++) {
    const { data, error } = await admin.rpc("fill_job_coords_from_cache", { p_limit: chunk });
    if (error) {
      // DB 가 붐비면 300건도 8초를 넘길 수 있다(12/4 전량 채우기 중 실측). 반씩 줄여 다시 하고, 50건도 안 되면 그때 실패.
      if (/statement timeout/i.test(error.message) && chunk > FILL_MIN_CHUNK) {
        chunk = Math.max(FILL_MIN_CHUNK, Math.floor(chunk / 2));
        continue;
      }
      throw new Error(`좌표 채우기 실패: ${error.message}`);
    }
    const n = Number(data ?? 0);
    total += n;
    if (n < chunk) break;
  }
  return total;
}

/** 남은 주소 수(진행 확인용). */
export async function countPendingGeocodes(): Promise<number> {
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");
  const { data, error } = await admin.rpc("count_pending_geocode_addresses");
  if (error) throw new Error(`남은 주소 수 조회 실패: ${error.message}`);
  return Number(data ?? 0);
}
