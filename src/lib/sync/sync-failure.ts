/*
  데이터 동기화(공고 · 지원금) 실패 이유를 사람이 읽을 말로 줄인다.
  운영 경보 문자(services/sync-failure-alert.service.ts)와 어드민 대시보드 "데이터 동기화" 카드가 같이 쓴다.
  kind 는 경보 중복 막기 열쇠에도 들어간다 — 같은 이유로 매일 실패해도 문자는 며칠에 한 번만 가게.
*/

export type SyncFailureKind = "hold" | "save" | "db_timeout" | "network" | "http" | "config" | "chain" | "other";

const LABELS: Record<SyncFailureKind, string> = {
  hold: "갱신은 됐지만 사라진 제도 내리기 보류",
  save: "DB 저장 실패가 많음",
  db_timeout: "DB 시간 초과",
  network: "외부 API 연결 실패",
  http: "외부 API 응답 오류",
  config: "키·설정 문제",
  chain: "다음 묶음 호출 실패",
  other: "기타 오류",
};

/** 출처 코드(job_sync_runs.provider · support_sync_runs.provider)를 화면 · 문자에 쓸 이름으로. */
export const SYNC_SOURCE_LABELS: Record<string, string> = {
  work24: "고용24 공고",
  work24_detail: "고용24 공고 상세",
  ssis_welfare: "사회복지시설 공고",
  public_service: "지원금(정부24)",
  mock: "예시 공고(mock)",
};

export function syncSourceLabel(source: string): string {
  return SYNC_SOURCE_LABELS[source] ?? source;
}

export function classifySyncFailure(message: string | null | undefined): { kind: SyncFailureKind; label: string } {
  const m = message ?? "";
  let kind: SyncFailureKind = "other";
  // 문구 속 건수(503건 …)를 HTTP 코드로 잘못 읽지 않게 가장 먼저 본다
  if (/^내리기 보류/.test(m)) kind = "hold";
  else if (/^저장 실패/.test(m)) kind = "save";
  // DB 쪽 시간 초과: statement_timeout(57014) · lock_timeout(55P03, 다른 쓰기가 행을 잡고 있음)
  else if (/statement timeout|lock timeout|\b57014\b|\b55P03\b/i.test(m)) kind = "db_timeout";
  else if (/다음 (청크|묶음|배치)/.test(m)) kind = "chain";
  else if (/API_KEY|미설정|unauthori[sz]ed|forbidden|\b40[13]\b/i.test(m)) kind = "config";
  // 연결 시간 초과는 따로 선 낱말 "timeout" · "timed out" 만 본다. 예전 /timed? ?out/ 은 낱말 경계가 없어 "lock timeout"(DB)까지
  // 외부 API 연결 실패로 보냈다 — DB 시간 초과는 위에서 먼저 갈린다.
  else if (/fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|UND_ERR_\w*TIMEOUT|socket hang up|network|aborted|^terminated\b|\btimeout\b|\btimed out\b/i.test(m))
    kind = "network";
  else if (/HTTP \d{3}|status:? ?\d{3}|\b5\d{2}\b/i.test(m)) kind = "http";
  return { kind, label: LABELS[kind] };
}

/*
  성공한 공고 동기화 기록(job_sync_runs.status = success · partial)의 error_message 칸에 "끝난 공고 끄기" 단계 결과를 적는다.
  열을 늘리지 않으려고 자유 문구 칸을 같이 쓴다 — 실패 기록과는 status 로 갈리고, 실패 이유 분류(classifySyncFailure)는
  실패 기록에만 쓴다. 대시보드 "데이터 동기화" 카드(services/data-sync-health.service.ts)가 이 표시로
  "끝까지 마친 실행"과 "끄기 시간 상한에서 멈춘 실행"을 가른다(사회복지시설처럼 하루 끈 건수가 0인 날도 끝까지 마친 것으로).
*/
export const DEACTIVATE_NOTE_PREFIX = "끄기 ";
export const DEACTIVATE_DONE_NOTE = "끄기 완료: 목록 끝까지 받고 끝난 공고 끄기까지 마침";
const DEACTIVATE_CAPPED_PREFIX = "끄기 상한에서 멈춤";
export const DEACTIVATE_CAPPED_NOTE = `${DEACTIVATE_CAPPED_PREFIX}: 남은 끝난 공고는 다음 실행이 이어서 끔`;

export function deactivateStageNote(finished: boolean): string {
  return finished ? DEACTIVATE_DONE_NOTE : DEACTIVATE_CAPPED_NOTE;
}

/** 끄기가 시간 상한에서 멈춘 성공 기록인지. */
export function isDeactivateCappedNote(message: string | null | undefined): boolean {
  return (message ?? "").startsWith(DEACTIVATE_CAPPED_PREFIX);
}

/** 오류 원문을 화면용으로 짧게(앞 접두어 "[Repo.method] Supabase 작업 실패:" 같은 건 떼고). */
export function shortenSyncError(message: string | null | undefined, max = 80): string {
  const m = (message ?? "").replace(/^\[[^\]]+\]\s*/, "").replace(/^Supabase 작업 실패:\s*/, "").trim();
  return m.length > max ? `${m.slice(0, max - 1)}…` : m;
}

/** 운영 경보 문자 본문. 짧게 — 자세한 건 어드민 대시보드에서 본다. */
export function syncFailureAlertText(source: string, message: string | null | undefined): string {
  const { label } = classifySyncFailure(message);
  return `[바로취업] ${syncSourceLabel(source)} 동기화 실패: ${label}. 어드민 대시보드 '데이터 동기화'에서 확인하세요.`;
}

/** 끄기 도중 실패한 실행의 오류 문구 — 앞 묶음에서 이미 끈 건수를 덧붙인다(되돌리지 않으니 기록에 남겨야 숫자가 맞다). */
export function deactivationFailureMessage(message: string, deactivatedBeforeFailure: number): string {
  return deactivatedBeforeFailure > 0 ? `${message} (끄기 도중 실패: 앞 묶음에서 ${deactivatedBeforeFailure}건은 껐음)` : message;
}
