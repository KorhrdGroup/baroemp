import { after } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getSmsProvider } from "@/lib/sms";
import { isValidKoreanPhone, normalizePhone } from "@/lib/utils/phone";

// 알림 문자를 한 통도 못 보냈을 때 다시 보내 보기까지 기다리는 시간.
const RETRY_AFTER_MS = 10 * 60 * 1000;

/**
 * 운영자 알림 문자.
 * 받을 번호는 Vercel 환경변수 OPS_ALERT_PHONE (여럿이면 쉼표로: 01012345678,01098765432).
 * 번호가 없으면 서버 로그에만 남긴다.
 * 같은 key 는 cooldownHours 안에 한 번만 보낸다(DB 0094 claim_ops_alert, 서버가 여러 대여도 한 번).
 * 알림은 부가 기능이라 어떤 오류도 밖으로 던지지 않는다.
 */
export async function notifyOps(key: string, message: string, cooldownHours = 6): Promise<void> {
  console.error(`[ops-alert] ${key}: ${message}`);

  const phones = (process.env.OPS_ALERT_PHONE ?? "")
    .split(",")
    .map((p) => normalizePhone(p) ?? "")
    .filter((p) => isValidKoreanPhone(p));
  if (phones.length === 0) return;

  try {
    const admin = createAdminSupabaseClient();
    if (!admin) return;
    const { data: claimed, error } = await admin.rpc("claim_ops_alert", {
      p_key: key,
      p_cooldown: `${cooldownHours} hours`,
    });
    if (error) {
      console.error("[ops-alert] claim failed", error);
      return;
    }
    if (!claimed) return; // 최근에 이미 보냄

    const provider = getSmsProvider();
    const sent = provider
      ? await Promise.all(
          phones.map((phone) =>
            provider.sendText(phone, message).then(
              () => true,
              (e) => {
                console.error("[ops-alert] send failed", e);
                return false;
              },
            ),
          ),
        )
      : [];
    // 한 통도 못 보냈으면 10분 뒤에 한 번 더 보내 보게 시각을 당겨 둔다.
    // (지우면 공격 중 요청마다 다시 보내려 하고, 그대로 두면 6시간 동안 알림이 끊긴다.)
    if (!sent.some(Boolean)) {
      const cooldownMs = cooldownHours * 3_600_000;
      const retryAt = new Date(Date.now() - cooldownMs + Math.min(RETRY_AFTER_MS, cooldownMs)).toISOString();
      const { error: releaseError } = await admin.from("ops_alerts").update({ last_sent_at: retryAt }).eq("key", key);
      if (releaseError) console.error("[ops-alert] release failed", releaseError);
    }
  } catch (e) {
    console.error("[ops-alert] failed", e);
  }
}

/**
 * 응답을 보낸 뒤에 notifyOps 를 보낸다(next/server after — 서버리스에서 응답 뒤 함수가 끝나도 알림이 끊기지 않게).
 * 요청 밖(테스트 · 스크립트)에서 불려 after 를 못 쓰면 그 자리에서 기다리지 않고 보낸다. 오류는 밖으로 던지지 않는다.
 */
export function notifyOpsAfterResponse(key: string, message: string, cooldownHours = 6): void {
  const send = () => notifyOps(key, message, cooldownHours);
  try {
    after(send);
  } catch {
    void send();
  }
}
