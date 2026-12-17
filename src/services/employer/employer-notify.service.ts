// src/services/employer/employer-notify.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendTemplateAlimtalk } from "@/lib/alimtalk";
import { getSmsProvider } from "@/lib/sms";
import { buildNewApplicant, isMobilePhone } from "@/lib/alimtalk/templates";
import { normalizePhone } from "@/lib/utils/phone";
import { NOTIFY_THROTTLE_MINUTES } from "@/lib/employer/constants";

/**
 * 사장님에게 "새 지원자" 알림톡(UP_0085, 안 되면 문자로 대신 간다). 같은 공고는 10분에 한 번(jobs.last_applicant_notified_at).
 * 사장님이 알림 설정에서 새 지원자 알림을 껐으면(employer_businesses.notify_new_applicant=false) 보내지 않는다.
 * 실패해도 지원은 이미 접수됐으므로 던지지 않고 기록만 남긴다.
 */
export async function notifyEmployerOfApplicant(jobId: string): Promise<void> {
  try {
    const db = createAdminSupabaseClient();
    if (!db) return;
    const { data: job } = await db.from("jobs").select("id, title, owner_user_id").eq("id", jobId).maybeSingle();
    const j = job as { id: string; title: string; owner_user_id: string | null } | null;
    if (!j?.owner_user_id) return;
    // 더보기 › 알림 설정에서 "새 지원자 알림"을 끈 사장님에게는 보내지 않는다.
    // select("*") 라 0120 전 DB(칸 없음)에서도 오류가 나지 않고, 칸이 없거나 읽기에 실패하면 켜짐으로 본다.
    const { data: biz, error: bizError } = await db.from("employer_businesses").select("*").eq("user_id", j.owner_user_id).maybeSingle();
    if (bizError) console.error("[employer] notify setting read failed (켜짐으로 봄)", { jobId, error: bizError.message });
    if ((biz as { notify_new_applicant?: unknown } | null)?.notify_new_applicant === false) return;
    const { data: phone } = await db.from("point_phones").select("phone").eq("user_id", j.owner_user_id).maybeSingle();
    const to = normalizePhone((phone as { phone?: string } | null)?.phone);
    if (!to || !isMobilePhone(to)) return;
    // 시각을 조건부로 갱신해 한 건만 통과시킨다(동시에 들어온 지원이 알림을 두 번 보내지 않게).
    const now = new Date();
    const cutoff = new Date(now.getTime() - NOTIFY_THROTTLE_MINUTES * 60_000).toISOString();
    const { data: won } = await db
      .from("jobs")
      .update({ last_applicant_notified_at: now.toISOString() })
      .eq("id", j.id)
      .or(`last_applicant_notified_at.is.null,last_applicant_notified_at.lt.${cutoff}`)
      .select("id");
    if (!won || won.length === 0) return;
    const { count } = await db.from("direct_applications").select("id", { count: "exact", head: true }).eq("job_id", j.id).neq("status", "cancelled");
    const name = String((biz as { representative_name?: unknown } | null)?.representative_name ?? "");
    const message = buildNewApplicant({ name, jobId: j.id, jobTitle: j.title, appliedAt: now, applicants: count ?? 1 });
    const r = await sendTemplateAlimtalk({ phone: to, name: name || "사장님", message });
    if (r.ok) return;
    console.error("[employer] notify send failed", { jobId, uncertain: r.uncertain, error: r.error });
    // 알리고 · 중계기가 아예 받지 않으면 알리고의 문자 대체도 없다 → 예전처럼 문자로 바로 보낸다.
    // 받았는지 모르는 경우(uncertain)는 두 번 갈 수 있어 보내지 않는다(Opus 리뷰)
    if (!r.uncertain) await getSmsProvider()?.sendText(to, `${message.fallbackSubject}\n${message.fallbackMessage}`);
  } catch (e) {
    console.error("[employer] notify failed", { jobId, error: (e as Error).message });
  }
}
