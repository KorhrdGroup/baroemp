import { CONSULTATION_STATUSES, isConsultationStatus, type ConsultationRequestStatus } from "@/lib/consultation/constants";
import { isPointUseTopic } from "@/lib/points/use-places";
import { isRangeNotSatisfiable } from "@/lib/data/postgrest-paging";

/*
  관리자 > 취업 컨설팅 목록의 탭 · 페이지 계산(12/9 점검 1차 수정). 서버 · 화면 어디서나 쓰는 순수 계산만 둔다(admin-list.test.ts).
  - 예전엔 최근 300건만, 상태 구분 없이 보였다 → 처리 전(새 신청)이 묻히고, 운영 7건이 모두 '새 신청'으로 남았다.
  - 기본 탭은 "새 신청"(처리 전). 탭마다 건수를 같이 보여 준다.
*/

export type ConsultationFilter = ConsultationRequestStatus | "all";

/** 탭 순서. 처리 전(new)을 맨 앞 · 기본으로. */
export const CONSULTATION_FILTERS: readonly ConsultationFilter[] = [...CONSULTATION_STATUSES, "all"];

export const DEFAULT_CONSULTATION_FILTER: ConsultationFilter = "new";

export const CONSULTATION_PAGE_SIZE = 50;

/** 주소의 ?status= 를 읽는다. 모르는 값이면 기본(새 신청). */
export function parseConsultationFilter(raw: unknown): ConsultationFilter {
  if (raw === "all") return "all";
  if (typeof raw === "string" && isConsultationStatus(raw)) return raw;
  return DEFAULT_CONSULTATION_FILTER;
}

/** 주소의 ?page= 를 1 이상 정수로. */
export function parsePage(raw: unknown): number {
  const n = typeof raw === "string" ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 10_000) : 1;
}

/** PostgREST range(from, to) — to 는 포함. */
export function pageRange(page: number, pageSize: number): { from: number; to: number } {
  const from = (Math.max(1, page) - 1) * pageSize;
  return { from, to: from + pageSize - 1 };
}

/**
 * 목록 응답(count:"exact" + range)을 이번 쪽 줄 · 전체 수로. 진짜 오류면 null(부르는 쪽이 던진다).
 * 마지막 쪽 뒤(처리해서 건수가 줄었는데 예전 쪽 번호로 들어옴 · 주소에 큰 page)는 PostgREST 가 416 · PGRST103 을 주는데,
 * 화면 전체 오류 대신 빈 쪽 + 따로 센 전체 수(knownTotal)로 돌려 "앞 쪽으로 돌아가 주세요"가 보이게 한다.
 */
export function resolveListPage<T>(
  res: { data: T[] | null; error: unknown; count: number | null },
  knownTotal: number,
): { rows: T[]; total: number } | null {
  if (res.error) return isRangeNotSatisfiable(res.error) ? { rows: [], total: knownTotal } : null;
  const rows = res.data ?? [];
  return { rows, total: res.count ?? rows.length };
}

export function totalPages(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
}

/** 목록 주소. 기본값(새 신청 · 1쪽)은 주소에서 뺀다. */
export function consultationListHref(filter: ConsultationFilter, page = 1): string {
  const params = new URLSearchParams();
  if (filter !== DEFAULT_CONSULTATION_FILTER) params.set("status", filter);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/admin/consultations?${qs}` : "/admin/consultations";
}

const UUID_IN_TEXT = /신청 번호 ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

/**
 * 포인트 사용 신청 줄(DB 0115 request_point_use 가 넣는 "[바로취업_포인트] … 신청 번호 <id>")에서 사용 신청 id 를 꺼낸다.
 * point_use_requests.consultation_request_id 로 못 찾을 때(예: 읽기 실패)의 예비 수단.
 */
export function pointUseRequestIdFromTopic(topic: string | null | undefined): string | null {
  if (!isPointUseTopic(topic)) return null;
  const m = UUID_IN_TEXT.exec(topic ?? "");
  return m ? m[1].toLowerCase() : null;
}

/** 포인트 관리 화면에서 그 사용 신청을 짚는 주소. id 를 모르면 사용 신청 목록으로. */
export function pointUseAdminHref(pointUseRequestId: string | null | undefined): string {
  return pointUseRequestId ? `/admin/points?req=${pointUseRequestId}#point-use-requests` : "/admin/points#point-use-requests";
}
