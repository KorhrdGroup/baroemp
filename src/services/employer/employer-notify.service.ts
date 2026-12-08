// src/services/employer/employer-notify.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getSmsProvider } from "@/lib/sms";
import { NOTIFY_THROTTLE_MINUTES } from "@/lib/employer/constants";

const SITE = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "https://www.job24.co.kr";

/**
 * 사장님에게 "새 지원자" 문자. 같은 공고는 10분에 한 번(jobs.last_applicant_notified_at).
 * 실패해도 지원은 이미 접수됐으므로 던지지 않고 기록만 남긴다.
 * 알림톡 ⑩ 이 승인되면 이 함수 안에서 알림톡으로 바꾼다.
 */
export async function notifyEmployerOfApplicant(jobId: string): Promise<void> {
  try {
    const db = createAdminSupabaseClient();
    if (!db) return;
    const { data: job } = await db.from("jobs").select("id, title, owner_user_id").eq("id", jobId).maybeSingle();
    const j = job as { id: string; title: string; owner_user_id: string | null } | null;
    if (!j?.owner_user_id) return;
    const { data: phone } = await db.from("point_phones").select("phone").eq("user_id", j.owner_user_id).maybeSingle();
    const to = (phone as { phone?: string } | null)?.phone;
    if (!to) return;
    const sms = getSmsProvider();
    if (!sms) return;
    // 시각을 조건부로 갱신해 한 건만 통과시킨다(동시에 들어온 지원이 문자를 두 번 보내지 않게).
    const now = new Date();
    const cutoff = new Date(now.getTime() - NOTIFY_THROTTLE_MINUTES * 60_000).toISOString();
    const { data: won } = await db
      .from("jobs")
      .update({ last_applicant_notified_at: now.toISOString() })
      .eq("id", j.id)
      .or(`last_applicant_notified_at.is.null,last_applicant_notified_at.lt.${cutoff}`)
      .select("id");
    if (!won || won.length === 0) return;
    const chars = Array.from(j.title);
    const title = chars.length > 20 ? `${chars.slice(0, 20).join("")}…` : j.title;
    await sms.sendText(to, `[한평생 바로취업] "${title}" 공고에 새 지원자가 있어요.\n${SITE}/employer/jobs/${j.id}/applicants`);
  } catch (e) {
    console.error("[employer] notify failed", { jobId, error: (e as Error).message });
  }
}
