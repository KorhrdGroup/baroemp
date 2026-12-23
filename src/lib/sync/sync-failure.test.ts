import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEACTIVATE_CAPPED_NOTE,
  DEACTIVATE_DONE_NOTE,
  DEACTIVATE_NOTE_PREFIX,
  classifySyncFailure,
  deactivateStageNote,
  deactivationFailureMessage,
  isDeactivateCappedNote,
  shortenSyncError,
  syncFailureAlertText,
  syncSourceLabel,
} from "./sync-failure";

test("실제 job_sync_runs 에 남은 실패 문구를 이유별로 나눈다", () => {
  assert.equal(
    classifySyncFailure("[JobRepository.deactivateStale] Supabase 작업 실패: canceling statement due to statement timeout | 57014").kind,
    "db_timeout",
  );
  assert.equal(classifySyncFailure("fetch failed").kind, "network");
  assert.equal(classifySyncFailure("다음 청크(https://www.job24.co.kr, startPage=451) 호출 실패: HTTP 401").kind, "chain");
  assert.equal(classifySyncFailure("WELFARE_JOB_API_KEY 미설정").kind, "config");
  assert.equal(classifySyncFailure("Work24 API HTTP 502").kind, "http");
  assert.equal(classifySyncFailure("알 수 없는 문제").kind, "other");
  assert.equal(classifySyncFailure(undefined).kind, "other");
});

test("화면용 오류는 접두어를 떼고 짧게", () => {
  assert.equal(
    shortenSyncError("[JobRepository.deactivateStale] Supabase 작업 실패: canceling statement due to statement timeout | 57014"),
    "canceling statement due to statement timeout | 57014",
  );
  const long = shortenSyncError("x".repeat(200), 20);
  assert.equal(long.length, 20);
  assert.ok(long.endsWith("…"));
  assert.equal(shortenSyncError(null), "");
});

test("문자 본문에 출처 이름과 이유가 들어가고 오류 원문은 안 들어간다", () => {
  const text = syncFailureAlertText("work24", "canceling statement due to statement timeout | 57014");
  assert.match(text, /고용24 공고/);
  assert.match(text, /DB 시간 초과/);
  assert.doesNotMatch(text, /57014/);
  assert.equal(syncSourceLabel("unknown_src"), "unknown_src");
});

test("lock timeout(55P03)은 DB 시간 초과, 연결 시간 초과(timeout · timed out)는 외부 API 연결 실패", () => {
  assert.equal(classifySyncFailure("canceling statement due to lock timeout | 55P03").kind, "db_timeout");
  assert.equal(classifySyncFailure("[JobRepository.deactivateStale] Supabase 작업 실패: 55P03").kind, "db_timeout");
  assert.equal(classifySyncFailure("Connect Timeout Error").kind, "network");
  assert.equal(classifySyncFailure("request timed out after 30000ms").kind, "network");
  assert.equal(classifySyncFailure("The operation was aborted due to timeout").kind, "network");
  // 헤더를 받은 뒤 본문을 받다 끊기면 undici 가 "terminated" 를 던진다(재시도도 다 실패했을 때 기록된다)
  assert.equal(classifySyncFailure("terminated").kind, "network");
  // 낱말 속 글자는 잡지 않는다
  assert.equal(classifySyncFailure("checkout timedout_flag").kind, "other");
});

test("다음 묶음 호출 실패 문구(next-chunk)는 chain 으로", () => {
  assert.equal(classifySyncFailure("다음 묶음(https://www.job24.co.kr, chain=3) 호출 실패: HTTP 401").kind, "chain");
  assert.equal(classifySyncFailure("다음 묶음(startPage=451) 호출 실패: fetch failed").kind, "chain");
});

test("끄기 단계 표시: 끝까지 마침 · 상한에서 멈춤 구분, 부분 끈 건수 문구", () => {
  assert.equal(deactivateStageNote(true), DEACTIVATE_DONE_NOTE);
  assert.equal(deactivateStageNote(false), DEACTIVATE_CAPPED_NOTE);
  assert.equal(isDeactivateCappedNote(DEACTIVATE_CAPPED_NOTE), true);
  assert.equal(isDeactivateCappedNote(DEACTIVATE_DONE_NOTE), false);
  // 대시보드 "끝까지 마친 실행" 조회가 이 머리말로 찾는다(data-sync-health.service)
  assert.equal(DEACTIVATE_DONE_NOTE.startsWith(DEACTIVATE_NOTE_PREFIX), true);
  assert.equal(DEACTIVATE_CAPPED_NOTE.startsWith(DEACTIVATE_NOTE_PREFIX), true);
  assert.equal(deactivationFailureMessage("boom", 0), "boom");
  assert.equal(deactivationFailureMessage("boom", 12), "boom (끄기 도중 실패: 앞 묶음에서 12건은 껐음)");
});

test("지원금 내리기 보류는 따로 가른다(문구 속 건수를 HTTP 코드로 읽지 않는다)", () => {
  assert.equal(classifySyncFailure("내리기 보류: 내릴 제도가 너무 많음(503건, 상한 500)").kind, "hold");
  assert.equal(classifySyncFailure("저장 실패: 503건").kind, "save");
});
