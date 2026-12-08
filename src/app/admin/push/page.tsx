import { PushSendForm, type PushDeviceStats } from "@/features/admin/push-send-form";
import { PushFunnelTable } from "@/features/admin/push-funnel-table";
import { getPushFunnel } from "@/services/push-funnel.service";
import { isPushConfigured } from "@/lib/push/fcm";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";

/** 기기 수만 센다(행을 다 읽지 않는다). */
async function countDevices(myId: string): Promise<PushDeviceStats> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { total: 0, ios: 0, android: 0, members: 0, mine: 0, failed: true };
  const head = { count: "exact" as const, head: true };
  const [total, ios, android, members, mine] = await Promise.all([
    admin.from("push_tokens").select("token", head),
    admin.from("push_tokens").select("token", head).eq("platform", "ios"),
    admin.from("push_tokens").select("token", head).eq("platform", "android"),
    admin.from("push_tokens").select("token", head).not("user_id", "is", null),
    admin.from("push_tokens").select("token", head).eq("user_id", myId),
  ]);
  return {
    total: total.count ?? 0,
    ios: ios.count ?? 0,
    android: android.count ?? 0,
    members: members.count ?? 0,
    mine: mine.count ?? 0,
    // 하나라도 못 셌으면 숫자를 믿을 수 없다 → 화면에 알리고 전체 발송을 막는다.
    failed: [total, ios, android, members, mine].some((r) => r.error || r.count === null),
  };
}

const DATE = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "long" });

export default async function AdminPushPage() {
  const me = await assertAdminPage("/admin/push");
  const [stats, funnel] = await Promise.all([countDevices(me.id), getPushFunnel()]);
  const configured = isPushConfigured();

  return (
    <div className="flex max-w-[1100px] flex-col gap-6 text-[#191F28]">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold tracking-tight">앱 푸시</h1>
          <p className="flex flex-wrap gap-1.5 text-[13px] text-[#6B7684]">
            <span>
              알림 허용 <b className="text-[#191F28]">{stats.total.toLocaleString("ko-KR")}대</b>
            </span>
            ·<span>아이폰 {stats.ios.toLocaleString("ko-KR")}</span>·<span>안드로이드 {stats.android.toLocaleString("ko-KR")}</span>·
            <span>회원 로그인 {stats.members.toLocaleString("ko-KR")}</span>
          </p>
          {stats.failed && (
            <p className="text-xs font-semibold text-[#B42318]">기기 수를 불러오지 못했어요. 새로고침해 주세요. (그동안 전체 발송은 막아 둬요)</p>
          )}
        </div>
        {configured ? (
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#0F9D58]">
            <span className="size-[7px] rounded-full bg-[#0F9D58]" />
            Firebase 연결됨
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#C76A06]">
            <span className="size-[7px] rounded-full bg-[#F59E0B]" />
            Firebase 미연결 (FIREBASE_SERVICE_ACCOUNT 없음)
          </span>
        )}
      </header>

      <PushSendForm configured={configured} stats={stats} dateLabel={DATE.format(new Date())} />

      <PushFunnelTable funnel={funnel} />
    </div>
  );
}
