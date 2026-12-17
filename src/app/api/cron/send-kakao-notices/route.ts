import { runKakaoNotices } from "@/services/kakao-notice.service";
import { notifyOps } from "@/services/ops-alert.service";

/**
 * 매일 10:30 KST(01:30 UTC) Vercel Cron. 공고 마감 · 지원 현황 · 포인트 소멸 알림톡(kakao-notice.service).
 * 인증은 다른 크론과 같은 CRON_SECRET. ?dryRun=1 이면 대상만 세고 보내지 않는다.
 */
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  const result = await runKakaoNotices({ dryRun, budgetMs: 240_000 });
  console.log("[cron:send-kakao-notices]", { dryRun, ...result });
  const failed = result.deadline.failed + result.progress.failed + result.pointExpiry.failed;
  if (result.errors.length || failed) await notifyOps("kakao-notices", `알림톡 발송 문제: 실패 ${failed}건, 오류 ${result.errors.length}건`);
  return Response.json({ ok: result.errors.length === 0, dryRun, ...result }, { status: result.errors.length ? 500 : 200 });
}
