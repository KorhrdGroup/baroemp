import { throwDataSourceError } from "./errors";

/**
 * PostgREST(Supabase REST)는 한 번 요청에 최대 1000행만 돌려준다. 그보다 많으면 오류 없이 앞 1000행에서 잘린다.
 * 그래서 "전부 읽어야 하는" 조회는 range 로 1000행씩 나눠 끝까지 읽는다.
 * 나눠 읽는 쿼리에는 순서가 바뀌지 않게 order(...) 를 꼭 붙인다(같은 값이 많으면 id 같은 고유 열을 하나 더).
 */
export const POSTGREST_PAGE_SIZE = 1000;

/** 실수로 끝없이 읽지 않게 두는 상한. 이걸 넘는 표는 집계를 DB(RPC · count)로 옮겨야 한다. */
export const DEFAULT_MAX_ROWS = 100_000;

type PageResult<T> = { data: T[] | null; error: unknown };

export interface FetchAllPagesOptions {
  pageSize?: number;
  maxRows?: number;
  /**
   * 상한(maxRows)에 닿았는데 뒤에 줄이 더 있을 때:
   * - "warn"(기본): 상한까지 돌려주고 console.warn 으로 남긴다(통계 · 목록 — 일부라도 보이는 게 낫다).
   * - "throw": 던진다(일부만 읽으면 잘못 동작하는 곳 — 예: 공고 알림 중복 발송 판단).
   */
  onTruncated?: "warn" | "throw";
}

export interface FetchAllPagesResult<T> {
  rows: T[];
  /** 상한에 닿아 뒤의 줄을 읽지 않았으면 true(엑셀처럼 "잘렸다"를 보여 줘야 하는 곳에서 쓴다) */
  truncated: boolean;
  maxRows: number;
}

/**
 * fetchPage(from, to) 를 1000행씩 불러 끝까지 이어 붙이고, 상한에서 잘렸는지도 알려 준다.
 * 중간에 오류가 나면 지금까지 읽은 것을 돌려주지 않고 던진다 — 반쯤 읽은 숫자를 맞는 숫자처럼 보이지 않게.
 * 상한에 딱 닿으면 한 줄만 더 물어 정말 더 있는지 확인한다(딱 상한만큼인 표를 "잘림"으로 잘못 알리지 않게).
 */
export async function fetchAllPagesWithInfo<T>(
  context: string,
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  options: FetchAllPagesOptions = {},
): Promise<FetchAllPagesResult<T>> {
  const pageSize = Math.max(1, options.pageSize ?? POSTGREST_PAGE_SIZE);
  const maxRows = Math.max(1, options.maxRows ?? DEFAULT_MAX_ROWS);
  const rows: T[] = [];
  let lastPageFull = false;
  for (let from = 0; from < maxRows; from += pageSize) {
    const to = Math.min(from + pageSize, maxRows) - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) throwDataSourceError(context, error);
    const page = data ?? [];
    rows.push(...page);
    lastPageFull = page.length >= to - from + 1;
    if (!lastPageFull) break;
  }
  let truncated = false;
  if (lastPageFull && rows.length >= maxRows) {
    const probe = await fetchPage(maxRows, maxRows);
    if (probe.error) throwDataSourceError(context, probe.error);
    truncated = (probe.data ?? []).length > 0;
  }
  if (truncated) {
    const message = `[${context}] 상한 ${maxRows.toLocaleString("ko-KR")}건에서 잘림 — 뒤의 줄은 읽지 않았다`;
    if (options.onTruncated === "throw") throw new Error(message);
    console.warn(message);
  }
  return { rows: rows.slice(0, maxRows), truncated, maxRows };
}

/**
 * fetchPage(from, to) 를 1000행씩 불러 끝까지 이어 붙인다(상한에서 잘리면 console.warn — fetchAllPagesWithInfo 참고).
 * 중간에 오류가 나면 지금까지 읽은 것을 돌려주지 않고 던진다 — 반쯤 읽은 숫자를 맞는 숫자처럼 보이지 않게.
 */
export async function fetchAllPages<T>(
  context: string,
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  options: FetchAllPagesOptions = {},
): Promise<T[]> {
  return (await fetchAllPagesWithInfo(context, fetchPage, options)).rows;
}

/**
 * count:"exact" 와 range 를 함께 쓴 목록에서 마지막 쪽 뒤를 달라고 하면(예: 건수가 줄어든 뒤 예전 쪽 번호로 들어옴)
 * PostgREST 는 빈 목록 대신 416 · PGRST103(Requested range not satisfiable)을 돌려준다. 오류 화면 대신 "빈 쪽"으로 다룬다.
 */
export function isRangeNotSatisfiable(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "PGRST103");
}

/**
 * count:"exact" + range 로 한 쪽을 읽는다. 마지막 쪽 뒤(PGRST103)면 빈 쪽으로 보고, 전체 수는 countAll(같은 조건 head 세기)로 따로 센다
 * (416 응답에는 count 가 실리지 않는다). 다른 오류는 던진다.
 */
export async function readPageWithTotal<T>(
  context: string,
  fetchPage: () => PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>,
  countAll: () => PromiseLike<{ count: number | null; error: unknown }>,
): Promise<{ rows: T[]; total: number }> {
  const res = await fetchPage();
  if (res.error) {
    if (!isRangeNotSatisfiable(res.error)) throwDataSourceError(context, res.error);
    const counted = await countAll();
    if (counted.error) throwDataSourceError(`${context}.count`, counted.error);
    return { rows: [], total: counted.count ?? 0 };
  }
  const rows = res.data ?? [];
  return { rows, total: res.count ?? rows.length };
}

/**
 * PostgREST 거르기 문법(or=(...), in.(...))에 값을 넣을 때 큰따옴표로 감싼다.
 * 괄호 · 쉼표 · 점 · 콜론 같은 문자가 그대로 들어가면 문법이 깨져 400 오류가 나거나 다른 조건으로 읽힌다.
 * 따옴표 안에서는 \ 와 " 만 \ 로 이스케이프하면 된다.
 */
export function quotePostgrestValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * 여러 열 중 하나라도 검색어를 포함하면 걸리는 or 조건(ilike) 문자열. 검색어가 비면 null.
 *
 * - 검색어 속 %, _ 는 ilike 에서 "아무 글자"로 읽히므로 \ 로 이스케이프해 글자 그대로 찾는다.
 * - * 는 PostgREST 가 % 로 바꿔 버리므로 뺀다.
 * - 괄호 · 쉼표 · 점 등은 quotePostgrestValue 로 감싸 문법이 깨지지 않게 한다.
 */
export function ilikeAnyFilter(columns: string[], keyword: string | undefined): string | null {
  const raw = (keyword ?? "").replace(/\*/g, "").trim();
  if (!raw || columns.length === 0) return null;
  const escaped = raw.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  const pattern = quotePostgrestValue(`%${escaped}%`);
  return columns.map((column) => `${column}.ilike.${pattern}`).join(",");
}
