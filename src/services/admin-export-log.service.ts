import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import type { CurrentUser } from "@/lib/auth/session";

/*
  관리자 엑셀 내보내기 기록(이사님 요청 10번). 표: admin_export_logs(0105).
  누가 · 언제 · 무엇을(대상 · 기간 · 몇 줄) 받았는지, 실패한 시도까지 남긴다.
*/

export interface ExportLogRow {
  id: string;
  adminEmail: string | null;
  adminName: string | null;
  domain: string;
  days: number | null;
  rowCount: number | null;
  ok: boolean;
  createdAt: string;
}

/** 기록을 남긴다. 남겼으면 true. 실패해도 던지지 않는다(부르는 쪽이 개인정보 파일이면 막는다). */
export async function logExport(input: {
  user: CurrentUser;
  domain: string;
  days: number;
  rowCount?: number;
  ok: boolean;
  error?: string;
}): Promise<boolean> {
  const client = createAdminSupabaseClient();
  if (!client) return false;
  const { error } = await client.from("admin_export_logs").insert({
    admin_id: input.user.id,
    admin_email: input.user.email ?? null,
    admin_name: input.user.name ?? null,
    domain: input.domain,
    days: input.days,
    row_count: input.rowCount ?? null,
    ok: input.ok,
    error: input.error?.slice(0, 500) ?? null,
  });
  if (error) {
    console.error("[admin-export] log failed", error.message);
    return false;
  }
  return true;
}

/** 최근 내려받기 기록. 표가 아직 없거나 못 읽으면 null(화면에 "기록을 못 불러옴"). */
export async function listRecentExports(limit = 20): Promise<ExportLogRow[] | null> {
  const client = createAdminSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from("admin_export_logs")
    .select("id,admin_email,admin_name,domain,days,row_count,ok,created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[admin-export] list logs failed", error.message);
    return null;
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    adminEmail: (r.admin_email as string | null) ?? null,
    adminName: (r.admin_name as string | null) ?? null,
    domain: String(r.domain),
    days: (r.days as number | null) ?? null,
    rowCount: (r.row_count as number | null) ?? null,
    ok: Boolean(r.ok),
    createdAt: String(r.created_at),
  }));
}
