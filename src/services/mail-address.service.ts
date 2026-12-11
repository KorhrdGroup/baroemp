import "server-only";
import { createHash } from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getSupabaseServiceRoleKey } from "@/lib/supabase/env";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { officeMailCodeUrl, usableMailAddress } from "@/lib/resume/resume-mail";
import { hashMailCode, MAIL_CODE_MAX_ATTEMPTS, MAIL_CODE_TTL_MS, makeMailCode, mailCodeMatches } from "@/lib/resume/mail-code";

/*
  이력서 "내 메일로 보내기" 받을 메일 확인(12-11). 가입 메일이 없는(카카오 · 휴대폰 · 애플) 회원이 받을 메일을 적으면
  ① 6자리 번호를 그 메일로 보내고(한평생오피스 POST /api/baro/mail-code, 고정 양식) ② 맞게 넣으면 auth app_metadata.mail_email 에 남긴다.
  확인 없이 적은 메일로 보내면 남의 주소로 회사 메일(admin@)이 나가는 통로가 된다(12-11 Opus 리뷰) — 그래서 번호 확인을 거친다.
  번호 보내기: 회원마다 한 시간 5번 · 하루 10번(activity_events resume_mail_code, 보내기 전에 남기고 센다). 번호: 10분 · 5번 틀리면 끝.
*/

const HOURLY_LIMIT = 5;
const DAILY_LIMIT = 10;

export type MailCodeStartResult = { ok: true; email: string } | { ok: false; reason: "bad-email" | "too-many" | "unavailable" | "failed" };
export type MailCodeConfirmResult = { ok: true; email: string } | { ok: false; reason: "wrong" | "expired" | "too-many" | "failed" };

function codeSecret(): string | null {
  const key = getSupabaseServiceRoleKey();
  return key ? createHash("sha256").update(`resume-mail-code:${key}`).digest("hex") : null;
}

function deployAllowsMail(): boolean {
  const env = process.env.VERCEL_ENV;
  return !env || env === "production";
}

async function recordAndCount(userId: string): Promise<{ hour: number; day: number } | null> {
  const client = createAdminSupabaseClient();
  if (!client) return null;
  try {
    await logActivityEvent({ userId, eventType: "resume_mail_code", entityType: "user", entityId: userId, metadata: {} });
    const count = async (sinceMs: number) => {
      const { count: n, error } = await client
        .from("activity_events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("event_type", "resume_mail_code")
        .gte("created_at", new Date(Date.now() - sinceMs).toISOString());
      if (error) throw error;
      return n ?? 0;
    };
    return { hour: await count(3_600_000), day: await count(86_400_000) };
  } catch (err) {
    console.error("[mail-code] 기록 · 세기 실패", err);
    return null;
  }
}

/** 받을 메일로 확인 번호를 보낸다. 던지지 않는다 */
export async function startMailAddressCheck(userId: string, rawEmail: string): Promise<MailCodeStartResult> {
  const email = usableMailAddress(rawEmail);
  if (!email) return { ok: false, reason: "bad-email" };
  const url = officeMailCodeUrl(process.env);
  const webhookSecret = process.env.BARO_POINTS_WEBHOOK_SECRET;
  const secret = codeSecret();
  const client = createAdminSupabaseClient();
  if (!deployAllowsMail() || !url || !webhookSecret || !secret || !client) return { ok: false, reason: "unavailable" };

  const recent = await recordAndCount(userId);
  if (!recent) return { ok: false, reason: "unavailable" };
  if (recent.hour > HOURLY_LIMIT || recent.day > DAILY_LIMIT) return { ok: false, reason: "too-many" };

  try {
    const code = makeMailCode();
    const { error } = await client.from("resume_mail_codes").upsert(
      {
        user_id: userId,
        email,
        code_hash: hashMailCode({ code, userId, email }, secret),
        attempts: 0,
        expires_at: new Date(Date.now() + MAIL_CODE_TTL_MS).toISOString(),
        created_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) throw error;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": webhookSecret },
      body: JSON.stringify({ to: email, code }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      console.error("[mail-code] 오피스가 거절", res.status, (await res.text().catch(() => "")).slice(0, 300));
      return { ok: false, reason: res.status === 429 ? "too-many" : "failed" };
    }
    return { ok: true, email };
  } catch (err) {
    console.error("[mail-code] 번호를 보내지 못함", err);
    return { ok: false, reason: "failed" };
  }
}

/** 적은 번호가 맞으면 그 메일을 계정(app_metadata.mail_email)에 남긴다. 던지지 않는다 */
export async function confirmMailAddress(userId: string, code: string): Promise<MailCodeConfirmResult> {
  const secret = codeSecret();
  const client = createAdminSupabaseClient();
  if (!secret || !client) return { ok: false, reason: "failed" };
  try {
    const { data: row, error } = await client
      .from("resume_mail_codes")
      .select("email, code_hash, attempts, expires_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!row || new Date(row.expires_at as string).getTime() < Date.now()) return { ok: false, reason: "expired" };
    const attempts = Number(row.attempts);
    if (attempts >= MAIL_CODE_MAX_ATTEMPTS) return { ok: false, reason: "too-many" };
    // 맞춰 보기 전에 한 번 센다 — 같은 횟수일 때만 올려서, 동시에 여러 번 넣어도 5번을 넘지 못한다
    const { data: bumped, error: bumpError } = await client
      .from("resume_mail_codes")
      .update({ attempts: attempts + 1 })
      .eq("user_id", userId)
      .eq("attempts", attempts)
      .select("user_id");
    if (bumpError) throw bumpError;
    if (!bumped?.length) return { ok: false, reason: "wrong" };

    const email = row.email as string;
    if (!mailCodeMatches({ code, userId, email }, row.code_hash as string, secret)) {
      return { ok: false, reason: attempts + 1 >= MAIL_CODE_MAX_ATTEMPTS ? "too-many" : "wrong" };
    }
    const { error: metaError } = await client.auth.admin.updateUserById(userId, { app_metadata: { mail_email: email } });
    if (metaError) throw metaError;
    await client.from("resume_mail_codes").delete().eq("user_id", userId);
    return { ok: true, email };
  } catch (err) {
    console.error("[mail-code] 확인 실패", err);
    return { ok: false, reason: "failed" };
  }
}
