import { refreshCertDemand } from "@/services/stats/cert-demand.service";

/**
 * 통계용 미리 세어 두는 표 갱신. Vercel Cron 이 매일 06:00 KST 에 부른다(vercel.json) —
 * 공고 동기화(03:00 · 04:30 · 05:00 KST) 뒤라야 그날 공고 수가 맞다.
 * 지금은 자격증별 공고 수(cert_demand_daily) 하나. 자격 3개씩 나눠 세어 전체 10초 안팎이라 기다렸다가 결과를 돌려준다.
 * 인증: Vercel Cron 이 CRON_SECRET 을 Authorization: Bearer 로 보낸다.
 */
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await refreshCertDemand();
  console.log(`[cron/refresh-stats] ok=${result.ok} updated=${result.updated}` + (result.error ? ` error=${result.error}` : ""));
  return Response.json(result, { status: result.ok ? 200 : 500 });
}
