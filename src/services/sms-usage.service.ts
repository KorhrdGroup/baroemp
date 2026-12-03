import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { PURPOSE_LABELS, dailySendCap } from "@/services/phone-verification.service";
import type { PhoneVerificationPurpose } from "@/types";

export interface SmsUsageRow {
  purpose: PhoneVerificationPurpose;
  label: string;
  sent: number;
  cap: number;
}

/** 최근 24시간 목적별 인증 문자 발급 수(한도와 같은 기준으로 센다, 0092). 관리자 대시보드 경고용. */
export async function getSmsUsageLast24h(): Promise<SmsUsageRow[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) return [];
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const cap = dailySendCap();
  const purposes = Object.keys(PURPOSE_LABELS) as PhoneVerificationPurpose[];
  const results = await Promise.all(
    purposes.map((purpose) =>
      admin
        .from("phone_verifications")
        .select("id", { count: "exact", head: true })
        .eq("purpose", purpose)
        .gt("created_at", since),
    ),
  );
  const rows: SmsUsageRow[] = [];
  purposes.forEach((purpose, i) => {
    const r = results[i];
    // 못 센 목적은 0건으로 보이게 하지 않고 뺀다(경고가 조용히 사라지지 않게 로그는 남긴다).
    if (r.error) {
      console.error("[sms-usage] count failed", purpose, r.error);
      return;
    }
    rows.push({ purpose, label: PURPOSE_LABELS[purpose], sent: r.count ?? 0, cap });
  });
  return rows;
}
