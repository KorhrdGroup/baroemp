/*
  지원금(정부24) 동기화를 크론에서 나눠 달릴 때 쓰는 순수 규칙(단위 테스트).
  전량 1.1만 건이 10분쯤 걸려 한 번(300초)에 못 끝난다 → 시간 되는 만큼 돌고, 다음 쪽부터 자기 자신을 다시 부른다.
  실행 기록(support_sync_runs)은 한 사이클에 한 줄: 이어 달리는 동안 running, 끝까지 가야 success.
*/
export interface SupportSyncCarry {
  runId: string;
  /** 사이클 시작 시각. 이보다 전에 받은 채로 남은 제도 = 정부24 에서 사라진 제도 */
  staleBefore: string;
  fetched: number;
  added: number;
  updated: number;
  errors: number;
  /** 지금까지 본 가장 큰 전체 건수(마지막 쪽 응답 하나만 믿지 않게) */
  total: number;
}

/** 이 쪽을 넘으면 이어 달리지 않는다(100건씩 3만 건. 지금은 109쪽) */
export const SUPPORT_SYNC_PAGE_LIMIT = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function writeCarry(params: URLSearchParams, page: number, c: SupportSyncCarry): void {
  params.set("startPage", String(page));
  params.set("runId", c.runId);
  params.set("staleBefore", c.staleBefore);
  params.set("acc", [c.fetched, c.added, c.updated, c.errors, c.total].join("."));
}

/** 처음 부른 것이면 { startPage: 1, carry: null }, 값이 망가졌으면 null */
export function readCarry(params: URLSearchParams): { startPage: number; carry: SupportSyncCarry | null } | null {
  if (!params.has("startPage")) return { startPage: 1, carry: null };
  const startPage = Number(params.get("startPage"));
  const runId = params.get("runId") ?? "";
  const staleBefore = params.get("staleBefore") ?? "";
  const raw = params.get("acc") ?? "";
  const acc = raw.split(".").map(Number);
  if (!Number.isInteger(startPage) || startPage < 2 || startPage > SUPPORT_SYNC_PAGE_LIMIT) return null;
  if (!UUID.test(runId) || Number.isNaN(Date.parse(staleBefore))) return null;
  if (!/^\d+(\.\d+){4}$/.test(raw)) return null;
  const [fetched, added, updated, errors, total] = acc;
  return { startPage, carry: { runId, staleBefore, fetched, added, updated, errors, total } };
}

/**
 * 이번에 안 보인 제도를 바로 내리지 않고 이만큼 더 기다린다. 도는 동안 정부24 목록 순서가 밀려 한 번 빠질 수 있어서,
 * 일주일에 두 번(화 · 금) 도는 실행에서 연달아 안 보였을 때만 내려간다. 여드레면 그 사이 한 번이 실패해도 두 번은 본다.
 */
export const STALE_GRACE_DAYS = 8;

export function staleCutoff(cycleStartedAt: string): string {
  return new Date(Date.parse(cycleStartedAt) - STALE_GRACE_DAYS * 86_400_000).toISOString();
}

/** 목록에서 이만큼까지 모자란 것은 도는 동안 생긴 자연스러운 차이로 본다 */
const MISSING_ALLOWED = 30;

/**
 * 사라진 제도를 내려도 되는지. 안 되면 이유(문구의 "내리기 보류"로 sync-failure 가 종류를 가른다).
 * fresh: 이번 사이클에 목록에서 본 것으로 DB 에 표시된 제도 수(같은 제도를 두 번 받아도 한 번만, 저장에 실패한 기존 제도도 센다).
 * 8/31 에는 60쪽만 돌린 수동 실행이 멀쩡한 4,963건을 내렸다.
 */
export function staleBlockReason(input: { fresh: number; total: number; stale: number }): string | null {
  const missing = input.total - input.fresh;
  if (missing > MISSING_ALLOWED) return `내리기 보류: 목록을 다 받지 못함(${input.fresh}/${input.total})`;
  const limit = Math.max(500, Math.round(input.fresh * 0.1));
  if (input.stale > limit) return `내리기 보류: 내릴 제도가 너무 많음(${input.stale}건, 상한 ${limit})`;
  return null;
}

/** 저장 실패가 이만큼을 넘으면 "성공"으로 남기지 않는다. 몇 건은 넘기고, 무더기 실패(DB 칸 오류 등)는 알린다 */
const SAVE_ERRORS_ALLOWED = 30;

export function saveErrorReason(errors: number): string | null {
  return errors > SAVE_ERRORS_ALLOWED ? `저장 실패: ${errors}건` : null;
}
