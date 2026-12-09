/**
 * 일자리 검색 기록(trackJobSearchAction) 입력 다듬기.
 *
 * 서버 함수는 비회원도 부를 수 있어 화면 밖에서 아무 값이나 보낼 수 있다. 예전엔 filter.jobCategory 를
 * 그대로 받아 그 직종 공고를 마감 포함 통째로 읽었고(요양보호사 4.5만 건), 큰 filter · 검색어가 활동 로그에 그대로 쌓였다.
 * 여기서 모양 · 길이를 걸러 화면이 보내는 값(JobFiltersValue: 문자열 · 숫자 · 참거짓 · 문자열 배열)만 남긴다.
 * "use server" 파일은 async 함수만 내보낼 수 있어 따로 둔다.
 */

const MAX_TEXT = 100;
const MAX_FILTER_KEYS = 30;
const MAX_ARRAY_ITEMS = 30;
const MAX_ANONYMOUS_ID = 100;
/** 직종 값: 6자리 고용24 코드나 묶음 key(care_worker 같은). 이 밖의 값은 직종 조회에 쓰지 않는다. */
const JOB_CATEGORY_PATTERN = /^[A-Za-z0-9_]{1,40}$/;

export interface SanitizedJobSearchInput {
  anonymousId?: string;
  keyword?: string;
  filter?: Record<string, unknown>;
  resultCount: number;
  /** 관심 신호에 쓸 직종(filter.jobCategory 가 올바른 모양일 때만). */
  jobCategory?: string;
}

function cleanText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, MAX_TEXT) : undefined;
}

function cleanFilterValue(value: unknown): unknown {
  if (typeof value === "string") return value.slice(0, MAX_TEXT);
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    const items = value.filter((v): v is string => typeof v === "string").slice(0, MAX_ARRAY_ITEMS).map((v) => v.slice(0, MAX_TEXT));
    return items;
  }
  return undefined;
}

function cleanFilter(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>).slice(0, MAX_FILTER_KEYS)) {
    if (key.length > 40) continue;
    const cleaned = cleanFilterValue(raw);
    if (cleaned !== undefined) out[key] = cleaned;
  }
  return out;
}

export function sanitizeJobSearchInput(input: unknown): SanitizedJobSearchInput {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const anonymousId =
    typeof raw.anonymousId === "string" && raw.anonymousId.length > 0 && raw.anonymousId.length <= MAX_ANONYMOUS_ID ? raw.anonymousId : undefined;
  const filter = cleanFilter(raw.filter);
  const resultCount =
    typeof raw.resultCount === "number" && Number.isInteger(raw.resultCount) && raw.resultCount >= -1 ? Math.min(raw.resultCount, 10_000_000) : -1;
  const category = typeof filter?.jobCategory === "string" ? filter.jobCategory : undefined;
  return {
    anonymousId,
    keyword: cleanText(raw.keyword),
    filter,
    resultCount,
    jobCategory: category && JOB_CATEGORY_PATTERN.test(category) ? category : undefined,
  };
}
