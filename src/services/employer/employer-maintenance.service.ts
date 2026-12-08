import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { EMPLOYER_SOURCE } from "@/lib/employer/constants";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

/** 마감일이 어제 이전(한국 날짜)인 사장님 글을 마감. 마감일 당일은 남긴다. 숨김 상태 글도 마감 처리하고(hidden_reason 은 그대로) 해제 때 다시 열리지 않게 한다. */
export async function closeExpiredEmployerJobs(now = new Date()): Promise<number> {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const todayStartUtc = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate())).toISOString();
  const { data, error } = await admin()
    .from("jobs")
    .update({ is_active: false, closed_at: now.toISOString() })
    .eq("external_source", EMPLOYER_SOURCE)
    .is("closed_at", null)
    .lt("apply_deadline", todayStartUtc)
    .select("id");
  if (error) throw error;
  return (data ?? []).length;
}

/** 보관 기간(약 6개월)이 지난 이력서 사본을 지운다. */
export async function purgeExpiredSnapshots(now = new Date()): Promise<number> {
  const { data, error } = await admin()
    .from("direct_applications")
    .update({ resume_snapshot: null, snapshot_purged_at: now.toISOString() })
    .lt("snapshot_purge_after", now.toISOString())
    .is("snapshot_purged_at", null)
    .select("id");
  if (error) throw error;
  return (data ?? []).length;
}
