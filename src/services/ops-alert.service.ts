import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getSmsProvider } from "@/lib/sms";
import { isValidKoreanPhone, normalizePhone } from "@/lib/utils/phone";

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
    if (!provider) return;
    await Promise.all(
      phones.map((phone) =>
        provider.sendText(phone, message).catch((e) => console.error("[ops-alert] send failed", e)),
      ),
    );
  } catch (e) {
    console.error("[ops-alert] failed", e);
  }
}
