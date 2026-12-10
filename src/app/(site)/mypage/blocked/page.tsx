import type { Metadata } from "next";
import { Ban } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { PageHead } from "@/components/layout/page-head";
import { kstDate } from "@/lib/utils/kst-time";
import { listBlockedBusinesses, type BlockedBusinessItem } from "@/services/employer/blocked-business.service";
import { UnblockEmployerButton } from "@/features/employer/block-employer-button";
import { AppScreenHeader } from "@/features/app-ui/app-screen-header";

export const metadata: Metadata = { title: "차단한 사장님 | 한평생 바로취업" };

/**
 * 차단한 사장님 관리(설계 4-2 · 정책 14). 공고 상세의 "이 사장님 공고 안 보기"로 차단한 사업자 목록과 차단 풀기.
 * 앱은 설정(/mypage/settings) "차단한 사장님" 줄, 웹은 내 정보(/mypage/account)에서 온다. 앱 요청이면 앱 모양.
 */
export default async function BlockedBusinessesPage() {
  const user = await requireUser("/mypage/blocked");
  const inApp = await isAppRequest();
  let items: BlockedBusinessItem[] | null;
  try {
    items = await listBlockedBusinesses(user.id);
  } catch (e) {
    console.error("[mypage/blocked] 목록 읽기 실패", e);
    items = null;
  }

  if (inApp) {
    return (
      <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
        <AppScreenHeader label="설정" fallback="/mypage/settings" />
        <div className="space-y-4 px-5 pb-10">
          <h1 className="px-1 text-title-1 font-bold tracking-[-0.02em] text-slate-900">차단한 사장님</h1>
          <p className="px-1 text-body-2 break-keep text-slate-600">차단한 사장님의 공고는 일자리 목록 · 지도 · 추천 · 알림에 나오지 않아요.</p>
          <BlockedList items={items} app />
        </div>
      </div>
    );
  }

  return (
    <div className="draft3-theme page-fill flex flex-1 flex-col">
      <PageHead
        crumbs={[
          { label: "마이페이지", href: "/mypage" },
          { label: "내 정보", href: "/mypage/account" },
          { label: "차단한 사장님" },
        ]}
        title="차단한 사장님"
        description="차단한 사장님의 공고는 일자리 목록 · 지도 · 추천 · 알림에 나오지 않아요."
      />
      <div className="flex-1 bg-baro-page">
        <div className="mx-auto max-w-3xl px-4.5 pt-10 pb-20 lg:px-8">
          <BlockedList items={items} />
        </div>
      </div>
    </div>
  );
}

function BlockedList({ items, app = false }: { items: BlockedBusinessItem[] | null; app?: boolean }) {
  if (items === null) {
    return <p className="rounded-card bg-white p-6 text-body-2 font-medium text-slate-600">목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>;
  }
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-card bg-white px-6 py-10 text-center">
        <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-baro-field text-slate-500">
          <Ban className="size-6" />
        </span>
        <p className="mt-4 text-body-1 font-semibold text-slate-900">차단한 사장님이 없어요</p>
        <p className="mt-1 text-body-2 break-keep text-slate-600">
          사장님 직접 공고 아래 &ldquo;이 사장님 공고 안 보기&rdquo;를 누르면 여기에 모여요.
        </p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-slate-100 rounded-card bg-white">
      {items.map((b) => (
        <li key={b.businessId} className={app ? "flex min-h-16 items-center gap-4 px-5 py-3" : "flex items-center gap-4 px-6 py-5 sm:px-8"}>
          <span className="min-w-0 flex-1">
            <span className="block text-body-1 font-semibold break-keep text-slate-900">{b.businessName || "(이름 없는 사업자)"}</span>
            <span className="mt-0.5 block text-body-3 text-slate-500">{kstDate(b.blockedAt)} 차단</span>
          </span>
          <UnblockEmployerButton businessId={b.businessId} className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 text-body-2" />
        </li>
      ))}
    </ul>
  );
}
