import "server-only";
import { isMockMode } from "@/lib/data/mode";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { renderResumePdf } from "./resume-pdf.service";
import { officeResumeMailUrl, RESUME_PDF_MAX_BYTES } from "@/lib/resume/resume-mail";

/*
  이력서를 내 메일로 보내기(12/10 피드백: "PDF로 저장"은 어르신에게 어렵다 → 바로 내 메일로. 12-11 연결).
  - 이력서 PDF 를 서버에서 만들고(resume-pdf.service) 한평생오피스로 넘기면, 오피스가 admin@korhrdcorp.co.kr 로 고정 양식 메일을 보낸다
    (오피스 POST /api/baro/resume-mail, 교육포인트 통로와 같은 공유 열쇠 BARO_POINTS_WEBHOOK_SECRET). 오피스도 하루 상한을 둔다.
  - 받는 사람은 확인된 메일만(번호로 확인한 메일 · 소셜이 확인한 메일, 부르는 쪽 · lib/resume/resume-mail resumeMailRecipient).
  - 한 시간 5번 · 하루 20번. 보내기 "전에" 시도를 기록(activity_events resume_mailed)하고 센다 — 동시에 여러 번 눌러도 · 실패를 반복해도 센다.
    기록 · 세기를 못 하면 보내지 않는다.
  - 운영 배포에서만 보낸다(Vercel 미리보기 배포는 안 보냄). 로컬 미리보기(Mock Mode)는 보낸 것처럼 흉내만 낸다.
*/

const HOURLY_LIMIT = 5;
const DAILY_LIMIT = 20;
/** 서버 함수 시간(60초) 안에서 나눠 쓴다: PDF 30초 · 오피스 나머지 — 끊기기 전에 스스로 멈춘다 */
const TOTAL_BUDGET_MS = 52_000;
const PDF_BUDGET_MS = 30_000;

function mockOnly(): boolean {
  return isMockMode() && process.env.NODE_ENV !== "production";
}

/** Vercel 미리보기(Preview) 배포는 보내지 않는다(운영 오피스로 실제 메일이 나가지 않게). 로컬(Vercel 밖)은 설정이 있으면 보낸다 */
function deployAllowsMail(): boolean {
  const env = process.env.VERCEL_ENV;
  return !env || env === "production";
}

/** 메일로 보내기를 쓸 수 있는가(설정이 다 있는가). 없으면 화면이 "PDF로 저장"만 보인다 */
export function resumeMailReady(): boolean {
  if (mockOnly()) return true;
  return deployAllowsMail() && Boolean(officeResumeMailUrl(process.env) && process.env.BARO_POINTS_WEBHOOK_SECRET);
}

export type ResumeMailResult = { ok: true } | { ok: false; reason: "unavailable" | "too-many" | "too-big" | "failed" };

/** 시도를 먼저 남기고(지금 것 포함) 최근 횟수를 센다. 못 하면 null — 보내지 않는다 */
async function recordAttemptAndCount(userId: string, resumeId: string): Promise<{ hour: number; day: number } | null> {
  const client = createAdminSupabaseClient();
  if (!client) return null;
  try {
    await logActivityEvent({ userId, eventType: "resume_mailed", entityType: "resume", entityId: resumeId, metadata: { format: "pdf" } });
    const count = async (sinceMs: number) => {
      const { count: n, error } = await client
        .from("activity_events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("event_type", "resume_mailed")
        .gte("created_at", new Date(Date.now() - sinceMs).toISOString());
      if (error) throw error;
      return n ?? 0;
    };
    return { hour: await count(3_600_000), day: await count(86_400_000) };
  } catch (err) {
    console.error("[resume-mail] 시도 기록 · 세기 실패", err);
    return null;
  }
}

/** 이력서를 확인된 받을 메일로 PDF 첨부해 보낸다. 던지지 않는다 */
export async function sendResumeMail(input: { resumeId: string; userId: string; to: string; name?: string }): Promise<ResumeMailResult> {
  if (mockOnly()) {
    await new Promise((r) => setTimeout(r, 600));
    return { ok: true };
  }
  const started = Date.now();
  const url = officeResumeMailUrl(process.env);
  const secret = process.env.BARO_POINTS_WEBHOOK_SECRET;
  if (!deployAllowsMail() || !url || !secret) return { ok: false, reason: "unavailable" };

  const recent = await recordAttemptAndCount(input.userId, input.resumeId);
  if (!recent) return { ok: false, reason: "unavailable" };
  // 지금 시도까지 센 값이라 상한을 "넘으면" 막는다
  if (recent.hour > HOURLY_LIMIT || recent.day > DAILY_LIMIT) return { ok: false, reason: "too-many" };

  try {
    const pdf = await renderResumePdf(input.resumeId, input.userId, PDF_BUDGET_MS);
    if (pdf.length > RESUME_PDF_MAX_BYTES) return { ok: false, reason: "too-big" };
    const leftMs = TOTAL_BUDGET_MS - (Date.now() - started);
    if (leftMs < 5_000) return { ok: false, reason: "failed" };
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-webhook-secret": secret },
      body: JSON.stringify({ to: input.to, name: input.name ?? "", pdfBase64: pdf.toString("base64") }),
      signal: AbortSignal.timeout(leftMs),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("[resume-mail] 오피스가 거절", res.status, body.slice(0, 300));
      return { ok: false, reason: res.status === 413 ? "too-big" : res.status === 429 ? "too-many" : "failed" };
    }
    return { ok: true };
  } catch (err) {
    console.error("[resume-mail] 보내지 못함", err);
    return { ok: false, reason: "failed" };
  }
}
