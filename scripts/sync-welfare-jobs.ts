/**
 * 사회복지시설 구인정보(한국사회보장정보원) 동기화를 손으로 돌린다.
 *   시험(저장 안 함): npm run sync:welfare-jobs -- --dry-run
 *   실제 저장:        npm run sync:welfare-jobs
 * 운영에서는 Vercel Cron(/api/cron/sync-welfare-jobs)이 매일 돈다.
 */
import { syncWelfareJobs } from "@/services/welfare-job-sync.service";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const s = await syncWelfareJobs({ triggeredBy: "script", dryRun });
  console.log(JSON.stringify({ ...s, sample: s.sample?.map((j) => ({ ...j, rawPayload: undefined, description: j.description?.slice(0, 200) })) }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
