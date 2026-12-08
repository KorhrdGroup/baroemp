import { closeExpiredEmployerJobs, purgeExpiredSnapshots } from "@/services/employer/employer-maintenance.service";

/** 사장님 보드 하루 정리: 마감일 지난 글 마감 · 6개월 지난 이력서 사본 삭제. 인증은 다른 크론과 같은 CRON_SECRET. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    // 하나가 실패해도 어느 쪽인지 분명하게 보이도록 차례로 돌린다.
    const closed = await closeExpiredEmployerJobs();
    const purged = await purgeExpiredSnapshots();
    console.log("[cron:employer-board-daily]", { closed, purged });
    return Response.json({ closed, purged });
  } catch (error) {
    console.error("[cron:employer-board-daily] failed", error);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
