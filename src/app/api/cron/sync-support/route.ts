import { after } from "next/server";
import { isUsingMockSupportProvider } from "@/features/support/providers";
import { getSupportSyncRunRepository } from "@/lib/repositories";
import { syncSupportProgramsFromProvider } from "@/services/support-sync.service";
import { alertSyncFailure } from "@/services/sync-failure-alert.service";
import { callNextChunk } from "@/lib/sync/next-chunk";
import { readCarry, SUPPORT_SYNC_PAGE_LIMIT, writeCarry } from "@/lib/sync/support-sync-chain";

/**
 * 지원금(정부24) 전량 동기화. Vercel Cron 이 매주 화 · 금요일 02:00 KST 에 부른다(vercel.json).
 * 전량이 10분쯤 걸려 한 번(300초)에 못 끝난다 → 시간 되는 만큼 돌고 다음 쪽부터 자기 자신을 부른다(sync-jobs 와 같은 방식).
 * 이어 달리는 값은 주소에 싣는다(lib/sync/support-sync-chain). 사라진 제도는 마지막에 한 번만 내린다.
 * 인증: CRON_SECRET.
 */
export const maxDuration = 300;

/** 새 쪽을 시작하지 않는 시각. 한 쪽(100건)은 6~15초 걸린다 */
const BUDGET_MS = 180_000;
/** 이 안에 시작해 아직 도는 실행이 있으면 새로 시작하지 않는다 */
const OVERLAP_MS = 30 * 60 * 1000;
const SOURCE = "public_service" as const;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const read = readCarry(url.searchParams);
  if (!read) return Response.json({ error: "bad chain params" }, { status: 400 });
  const deadlineAt = Date.now() + BUDGET_MS;

  after(async () => {
    try {
      await runChunk(url, secret, read, deadlineAt);
    } catch (error) {
      // 기록조차 남기지 못한 경우(DB 장애 등)에도 운영자는 알게 한다
      console.error("[cron/sync-support] failed", error);
      await alertSyncFailure(SOURCE, error instanceof Error ? error.message : String(error));
    }
  });
  return Response.json({ accepted: true, startPage: read.startPage }, { status: 202 });
}

async function runChunk(url: URL, secret: string, read: NonNullable<ReturnType<typeof readCarry>>, deadlineAt: number): Promise<void> {
  const runs = getSupportSyncRunRepository();
  const fail = async (runId: string, message: string) => {
    await runs.update(runId, { status: "failed", completedAt: new Date().toISOString(), errorMessage: message });
    console.error(`[cron/sync-support] ${message}`);
    await alertSyncFailure(SOURCE, message);
  };

  if (!read.carry) {
    // 키가 없으면 예시 제공자로 바뀌어 예시 제도가 운영에 저장된다 → 아무것도 저장하지 않고 실패로 남긴다
    if (isUsingMockSupportProvider()) {
      const run = await runs.create({ provider: SOURCE, startedAt: new Date().toISOString(), status: "running", triggeredBy: "vercel-cron" });
      return fail(run.id, "PUBLIC_SERVICE_API_KEY 미설정");
    }
    const latest = await runs.findLatestByProvider(SOURCE);
    if (latest?.status === "running" && Date.now() - Date.parse(latest.startedAt) < OVERLAP_MS) {
      console.log("[cron/sync-support] 이미 도는 실행이 있어 건너뜀");
      return;
    }
  }

  const s = await syncSupportProgramsFromProvider({
    triggeredBy: "vercel-cron",
    startPage: read.startPage,
    maxPages: SUPPORT_SYNC_PAGE_LIMIT,
    carry: read.carry ?? undefined,
    deadlineAt,
  });
  console.log(
    `[cron/sync-support] pages ${read.startPage}~: fetched=${s.fetchedCount} new=${s.newCount} updated=${s.updatedCount} ` +
      `deactivated=${s.deactivatedCount} errors=${s.errorCount} next=${s.next?.page ?? "끝"}` + (s.errorMessage ? ` error=${s.errorMessage}` : ""),
  );
  if (s.errorMessage) await alertSyncFailure(SOURCE, s.errorMessage);
  if (!s.next) return;

  // 공개 도메인으로 부른다(*.vercel.app 은 로그인 벽에 막힌다, sync-jobs 설명)
  const next = new URL(url.pathname, process.env.NEXT_PUBLIC_SITE_URL ?? url.origin);
  writeCarry(next.searchParams, s.next.page, s.next.carry);
  const failure = await callNextChunk(next, secret, `startPage=${s.next.page}`);
  // 여기서 끊기면 이번 사이클은 끝이다. 기록을 실패로 닫아 상태 카드가 맞는 이유를 보이게 한다
  if (failure) await fail(s.next.carry.runId, failure);
}
