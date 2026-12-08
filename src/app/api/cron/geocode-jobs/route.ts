import { after } from "next/server";
import { countPendingGeocodes, geocodeJobs } from "@/services/job-geocode.service";

/**
 * 공고 좌표 채우기(일자리 지도용). sync-job-details 와 같은 방식으로 배치를 이어 붙인다:
 *  1. 요청을 받으면 즉시 202 로 응답하고 after() 에서 한 배치(주소 limit 개)를 처리한다.
 *  2. 남은 주소가 있으면 자기 자신을 다시 호출한다.
 *  3. 물어본 주소는 job_geocodes 에 남아 대상에서 빠지므로 이어받기가 된다.
 *
 * 카카오 주소 검색 하루 한도를 넘지 않게 한 사이클 최대 MAX_CHAINS × limit 개까지만 묻는다.
 * 한 배치는 220초 안에서만 묻고(maxDuration 300초에 잘리지 않게) 남은 주소는 다음 배치로 넘긴다.
 * 로컬 스크립트가 돌고 있으면(busy) 이번 사이클은 쉰다.
 * 매일 새로 들어온 공고(sync-jobs 뒤)를 채우는 용도이고, 처음 전량은 scripts/geocode-jobs.ts 로 채운다.
 * 인증은 다른 크론과 같은 CRON_SECRET.
 */
export const maxDuration = 300;

const MAX_CHAINS = Number(process.env.JOB_GEOCODE_MAX_CHAINS ?? 40);

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const chain = Math.max(0, Number(url.searchParams.get("chain") ?? 0));
  if (chain > MAX_CHAINS) {
    return Response.json({ error: "chain limit exceeded", chain }, { status: 400 });
  }
  const limitParam = Number(url.searchParams.get("limit"));
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 1000) : 500;

  after(async () => {
    try {
      // 300초 제한 안에: 예산 220초 + 마지막 채우기 30초 + 늦게 끝나는 카카오 · DB 호출 여유.
      const s = await geocodeJobs({ limit, budgetMs: 220_000 });
      if (s.busy) {
        // 첫 배치(chain 0)면 로컬 스크립트가 도는 정상 상황. 이어 붙인 배치에서 busy 면 앞 배치가 자리를 못 풀었을 수 있어 오류로 남긴다.
        const log = chain > 0 ? console.error : console.log;
        log(
          `[cron/geocode-jobs] chain=${chain} 다른 좌표 작업이 돌고 있어 이번엔 쉼` +
            (chain > 0 ? " (앞 배치가 자리를 못 풀었거나 로컬 스크립트가 도는 중)" : ""),
        );
        return;
      }
      console.log(
        `[cron/geocode-jobs] chain=${chain} asked=${s.asked} ok=${s.ok} notFound=${s.notFound} failed=${s.failed} ` +
          `filled=${s.filled} hasMore=${s.hasMore}`,
      );
      if (s.stopped) {
        // 키 문제 · 한도 초과 · 카카오 장애. 매일 조용히 아무것도 안 채우는 일이 없게 오류로 남긴다.
        console.error(`[cron/geocode-jobs] chain=${chain} 멈춤: ${s.stopped}`);
      }
      if (s.hasMore && chain < MAX_CHAINS) {
        // *.vercel.app 주소는 Vercel 인증에 막혀 자기 호출이 닿지 않는다 - sync-jobs/route.ts 참고.
        const next = new URL(url.pathname + url.search, process.env.NEXT_PUBLIC_SITE_URL ?? url.origin);
        next.searchParams.set("chain", String(chain + 1));
        const res = await fetch(next, { headers: { authorization: `Bearer ${secret}` }, redirect: "manual" });
        if (res.status !== 202) {
          console.error(`[cron/geocode-jobs] 다음 배치(${next.origin}, chain=${chain + 1}) 호출 실패: HTTP ${res.status}`);
        }
      } else {
        console.log(`[cron/geocode-jobs] 이번 사이클 끝. 남은 주소=${await countPendingGeocodes()}`);
      }
    } catch (error) {
      console.error("[cron/geocode-jobs] 배치 실패", error);
    }
  });

  return Response.json({ accepted: true, chain }, { status: 202 });
}
