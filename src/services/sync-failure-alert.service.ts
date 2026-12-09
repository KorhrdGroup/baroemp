import { notifyOps } from "@/services/ops-alert.service";
import { classifySyncFailure, syncFailureAlertText } from "@/lib/sync/sync-failure";

/**
 * 같은 출처 · 같은 이유의 실패는 이 시간 안에 문자 한 번만.
 * 동기화는 하루 한 번이라 6시간(notifyOps 기본)이면 고장이 이어지는 동안 매일 문자가 간다.
 * 3일에 한 번이면 "아직 안 고쳐졌다"는 알림은 되면서 폭탄 문자는 아니다. 이유가 바뀌면 바로 다시 보낸다.
 */
export const SYNC_ALERT_COOLDOWN_HOURS = 72;

/** 동기화 실패를 운영자에게 알린다. notifyOps 처럼 절대 throw 하지 않는다(동기화 기록 · 응답을 막지 않게). */
export async function alertSyncFailure(source: string, errorMessage: string | null | undefined): Promise<void> {
  try {
    const { kind } = classifySyncFailure(errorMessage);
    await notifyOps(`sync-failed:${source}:${kind}`, syncFailureAlertText(source, errorMessage), SYNC_ALERT_COOLDOWN_HOURS);
  } catch (e) {
    console.error("[sync-failure-alert] failed", e);
  }
}
