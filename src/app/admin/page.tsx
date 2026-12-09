import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAuthAnalyticsSnapshot } from "@/services/auth-analytics.service";
import { getSupportAnalyticsSnapshot } from "@/services/support-analytics.service";
import { getJobAnalyticsSnapshot } from "@/services/job-analytics.service";
import { activityEventLogger } from "@/lib/activity/event-logger";
import { getSmsUsageLast24h } from "@/services/sms-usage.service";
import { labelActivityEvent } from "@/lib/activity/event-labels";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { getDataSyncHealth, type SyncSourceHealth } from "@/services/data-sync-health.service";

function timeAgo(iso: string): string {
  const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 1) return "방금";
  if (diffMin < 60) return `${diffMin}분 전`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

/** 날짜 + 경과(예: 12. 8. 03:03 · 1일 전). 서버에서 그리므로 한국 시간으로 고정한다. */
function formatSyncTime(iso: string | null): string {
  if (!iso) return "기록 없음";
  const d = new Date(iso).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${d} · ${timeAgo(iso)}`;
}

const SYNC_LEVEL_STYLE: Record<SyncSourceHealth["level"], { dot: string; text: string; badge: string; ring: string }> = {
  ok: { dot: "bg-emerald-500", text: "text-slate-700", badge: "정상", ring: "ring-slate-200" },
  warn: { dot: "bg-amber-500", text: "text-amber-800", badge: "주의", ring: "ring-amber-200" },
  stale: { dot: "bg-red-500", text: "text-red-700", badge: "갱신 안 됨", ring: "ring-red-200" },
};

export default async function AdminDashboardPage() {
  await assertAdminPage();
  const [auth, support, job, recentEvents, smsUsage, syncHealth] = await Promise.all([
    getAuthAnalyticsSnapshot(),
    // 숫자 카드 하나가 실패해도 대시보드 전체가 오류 화면이 되지 않게 — 그 칸만 "—" 로(12/9 리뷰)
    getSupportAnalyticsSnapshot().catch((e) => {
      console.error("[admin] support analytics failed", e);
      return null;
    }),
    getJobAnalyticsSnapshot().catch((e) => {
      console.error("[admin] job analytics failed", e);
      return null;
    }),
    activityEventLogger.getRecentEvents(12).catch((e) => {
      console.error("[admin] recent events failed", e);
      return [];
    }),
    getSmsUsageLast24h().catch(() => []),
    // 카드 하나 못 그린다고 대시보드 전체가 깨지지 않게. 실패는 로그로 남긴다.
    getDataSyncHealth().catch((e) => {
      console.error("[admin] data sync health failed", e);
      return null;
    }),
  ]);
  // 인증 문자 하루 한도의 80% 를 넘은 목적. 다 차면 그 목적의 인증 문자가 멈춘다.
  const smsWarnings = smsUsage.filter((u) => u.sent >= u.cap * 0.8);

  const kpis = [
    ["전체 회원", `${auth.totalMembers}명`],
    ["신규가입 (7일)", `${auth.newMembersLast7d}명`],
    ["활성회원 (7일)", `${auth.activeMembersLast7d}명`],
    ["직업진단 완료", `${auth.funnel.assessmentCompleted}명`],
    ["채용공고 조회", job ? `${job.jobViewCount}회` : "—"],
    ["지원금 조회", support ? `${support.viewCount}회` : "—"],
  ] as const;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-title-3 font-bold text-slate-900">대시보드</h1>
        <p className="mt-1 text-label-1 text-slate-500">실제 회원·활동 데이터 기준 현황입니다.</p>
      </div>

      {smsWarnings.length > 0 && (
        <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-label-1 text-red-800 ring-1 ring-red-200">
          <p className="font-semibold">인증 문자 발송이 평소보다 훨씬 많습니다 (최근 24시간)</p>
          <ul className="mt-1 space-y-0.5">
            {smsWarnings.map((u) => (
              <li key={u.purpose}>
                {u.label}: {u.sent.toLocaleString()} / {u.cap.toLocaleString()}건
                {u.sent >= u.cap ? " — 한도에 걸려 이 인증 문자는 지금 멈춰 있습니다" : ""}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-red-700">
            자동 공격일 수 있습니다. 공격이 멈추면 길어도 24시간 안에 저절로 다시 보내집니다. 한도를 바꾸려면 Vercel 환경변수 SMS_DAILY_CAP 을 고치고 다시 배포합니다.
          </p>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map(([label, value]) => (
          <Card key={label} className="rounded-xl border-0 bg-white py-0 shadow-none ring-1 ring-slate-200">
            <CardHeader className="px-4 pt-4 pb-0">
              <CardTitle className="text-label-2 font-medium text-slate-500">{label}</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              <p className="text-title-2 font-bold text-slate-900">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card
        className={`rounded-xl border-0 bg-white py-0 shadow-none ring-1 ${SYNC_LEVEL_STYLE[syncHealth?.worstLevel ?? "ok"].ring}`}
      >
        <CardHeader className="border-b border-slate-100 px-4 py-3">
          <CardTitle className="text-label-1">데이터 동기화</CardTitle>
          <p className="text-label-2 text-slate-500">
            공고는 {syncHealth?.sources.find((s) => s.kind === "job")?.staleDays ?? 2}일, 지원금은{" "}
            {syncHealth?.sources.find((s) => s.kind === "support")?.staleDays ?? 14}일 넘게 갱신되지 않으면 빨갛게 표시합니다.
          </p>
        </CardHeader>
        <CardContent className="px-4 py-2">
          {!syncHealth ? (
            <p className="py-4 text-center text-label-1 text-slate-400">동기화 기록을 불러오지 못했습니다.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {syncHealth.sources.map((s) => {
                const style = SYNC_LEVEL_STYLE[s.level];
                return (
                  <li key={s.source} className="py-3 text-label-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-block size-2 rounded-full ${style.dot}`} aria-hidden />
                      <span className="font-semibold text-slate-900">{s.label}</span>
                      <span className={`text-label-2 font-medium ${style.text}`}>{style.badge}</span>
                      <span className={`text-label-2 ${style.text}`}>{s.note}</span>
                    </div>
                    <dl className="mt-1 grid gap-x-4 gap-y-0.5 pl-4 text-label-2 text-slate-500 sm:grid-cols-3">
                      <div>
                        <dt className="inline">{s.kind === "job" ? "끝까지 마친 동기화: " : "마지막 성공: "}</dt>
                        <dd className={`inline ${s.level === "stale" ? "font-semibold text-red-700" : "text-slate-700"}`}>
                          {formatSyncTime(s.lastGoodAt)}
                        </dd>
                      </div>
                      {s.kind === "job" && (
                        <div>
                          <dt className="inline">마지막 성공(일부라도): </dt>
                          <dd className="inline text-slate-700">{formatSyncTime(s.lastOkAt)}</dd>
                        </div>
                      )}
                      <div>
                        <dt className="inline">마지막 실패: </dt>
                        <dd className="inline text-slate-700">
                          {formatSyncTime(s.lastFailedAt)}
                          {s.failureLabel && (
                            <span className={`ml-1 ${s.level === "stale" ? "text-red-700" : "text-amber-800"}`} title={s.failureDetail ?? undefined}>
                              — {s.failureLabel}
                              {s.failureDetail ? ` (${s.failureDetail})` : ""}
                            </span>
                          )}
                        </dd>
                      </div>
                    </dl>
                    {s.kind === "support" && (
                      <p className="mt-1 pl-4 text-label-2 text-slate-500">
                        지원금은 자동으로 동기화되지 않습니다(전량 1.1만 건이 서버 시간 제한 안에 안 끝남). 개발 PC 저장소 폴더에서{" "}
                        <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-700">{syncHealth.supportCommand}</code> 를
                        돌려 주세요(약 10분, .env.local 필요, 운영 DB 에 바로 반영).
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <div>
        <Card className="rounded-xl border-0 bg-white py-0 shadow-none ring-1 ring-slate-200">
          <CardHeader className="border-b border-slate-100 px-4 py-3">
            <CardTitle className="text-label-1">최근 활동</CardTitle>
          </CardHeader>
          <CardContent className="px-4 py-2">
            {recentEvents.length === 0 ? (
              <p className="py-6 text-center text-label-1 text-slate-400">아직 활동 기록이 없습니다.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentEvents.map((e) => (
                  <li key={e.id} className="flex items-center justify-between py-2 text-label-1">
                    <span className="text-slate-700">{labelActivityEvent(e.eventType)}</span>
                    <span className="text-label-2 text-slate-400">{timeAgo(e.occurredAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
