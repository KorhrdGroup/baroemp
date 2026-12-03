import { Smartphone } from "lucide-react";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { PushSendForm } from "@/features/admin/push-send-form";
import { isPushConfigured } from "@/lib/push/fcm";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";

/** 기기 수만 센다(행을 다 읽지 않는다). */
async function countDevices() {
  const admin = createAdminSupabaseClient();
  if (!admin) return { total: 0, ios: 0, android: 0, members: 0 };
  const head = { count: "exact" as const, head: true };
  const [total, ios, android, members] = await Promise.all([
    admin.from("push_tokens").select("token", head),
    admin.from("push_tokens").select("token", head).eq("platform", "ios"),
    admin.from("push_tokens").select("token", head).eq("platform", "android"),
    admin.from("push_tokens").select("token", head).not("user_id", "is", null),
  ]);
  return { total: total.count ?? 0, ios: ios.count ?? 0, android: android.count ?? 0, members: members.count ?? 0 };
}

export default async function AdminPushPage() {
  await assertAdminPage();
  const devices = await countDevices();

  return (
    <AdminPageShell
      title="앱 푸시"
      description="앱(아이폰 · 안드로이드)을 설치하고 알림을 허용한 기기로 푸시 알림을 보냅니다. 처음에는 '내 기기'로 시험해 보세요."
      icon={Smartphone}
    >
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {[
          { label: "알림 허용 기기", value: `${devices.total}대` },
          { label: "아이폰", value: `${devices.ios}대` },
          { label: "안드로이드", value: `${devices.android}대` },
          { label: "회원 로그인 기기", value: `${devices.members}대` },
        ].map((k) => (
          <div key={k.label} className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
            <p className="text-label-2 text-slate-500">{k.label}</p>
            <p className="mt-1 text-title-3 font-bold text-slate-900">{k.value}</p>
          </div>
        ))}
      </div>

      <PushSendForm configured={isPushConfigured()} totalDevices={devices.total} />
    </AdminPageShell>
  );
}
