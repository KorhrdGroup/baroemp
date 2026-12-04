/**
 * 공고 좌표 처음 전량 채우기(일자리 지도용, DB 0110 적용 뒤).
 * 실행: npx tsx scripts/geocode-jobs.ts            — 남은 주소를 다 채울 때까지
 *       npx tsx scripts/geocode-jobs.ts 2000       — 이번엔 주소 2000개까지만
 * 마감 전 공고 주소 약 6.5만 개를 카카오 주소 검색으로 묻는다. 한도 초과(429)면 멈추고, 다음에 다시 돌리면 이어서 한다.
 * 매일 07:00(KST) 좌표 크론과 겹치면 한쪽이 기다린다(DB 자리 맡기). 되도록 그 시간은 피해서 돌린다.
 * DB 는 운영과 같다(.env.local).
 */
import { readFileSync } from "node:fs";
for (const line of readFileSync(".env.local", "utf-8").split("\n")) {
  const i = line.indexOf("=");
  if (i > 0 && !line.trimStart().startsWith("#")) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
}

async function main() {
  const { geocodeJobs, countPendingGeocodes } = await import("../src/services/job-geocode.service");
  const cap = Number(process.argv[2]) > 0 ? Number(process.argv[2]) : Infinity;
  const started = Date.now();
  const total = { asked: 0, ok: 0, notFound: 0, failed: 0, filled: 0 };
  console.log(`시작: 남은 주소 ${await countPendingGeocodes()}개`);
  let waits = 0;
  while (total.asked < cap) {
    const s = await geocodeJobs({ limit: Math.min(500, cap - total.asked), concurrency: 6, budgetMs: 240_000 });
    if (s.busy) {
      // 크론이 돌고 있다. 한 배치(최대 5분)가 끝나길 기다렸다 다시 맡는다.
      if (++waits > 40) {
        console.log("다른 좌표 작업이 너무 오래 돌고 있어 그만둡니다. 나중에 다시 실행하세요.");
        break;
      }
      console.log("  다른 좌표 작업(크론)이 돌고 있어 15초 뒤 다시 시도");
      await new Promise((r) => setTimeout(r, 15_000));
      continue;
    }
    waits = 0;
    for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += s[k];
    console.log(`  +${s.asked} (찾음 ${s.ok} · 못 찾음 ${s.notFound} · 실패 ${s.failed}) 공고 ${s.filled}건 채움 · 누적 ${total.asked}`);
    if (s.stopped) {
      console.log(`멈춤: ${s.stopped}`);
      break;
    }
    if (!s.hasMore) break;
  }
  console.log(JSON.stringify({ ...total, 남은주소: await countPendingGeocodes() }, null, 2));
  console.log(`소요: ${Math.round((Date.now() - started) / 1000)}초`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
