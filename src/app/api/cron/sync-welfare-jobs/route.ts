import { after } from "next/server";
import { syncWelfareJobs } from "@/services/welfare-job-sync.service";

/**
 * 사회복지시설 구인정보(한국사회보장정보원) 동기화. Vercel Cron 이 매일 04:30 KST 에 부른다(vercel.json) —
 * 고용24 동기화(03:00) 뒤라야 고용24 와 겹치는 공고를 거를 수 있다.
 * 전량이 약 1,700건(18번 호출)이라 청크로 나누지 않고 한 번에 돈다.
 * 인증: Vercel Cron 이 CRON_SECRET 을 Authorization: Bearer 로 보낸다.
 */
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  after(async () => {
    const s = await syncWelfareJobs({ triggeredBy: "vercel-cron" });
    console.log(
      `[cron/sync-welfare-jobs] fetched=${s.fetchedCount} new=${s.newCount} updated=${s.updatedCount} ` +
        `dupWork24=${s.duplicateOfWork24} deactivated=${s.deactivatedCount} errors=${s.errorCount} reachedEnd=${s.reachedEnd}` +
        (s.errorMessage ? ` error=${s.errorMessage}` : ""),
    );
  });
  return Response.json({ accepted: true }, { status: 202 });
}
