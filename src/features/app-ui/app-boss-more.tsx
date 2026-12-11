"use client";

import { useState, useTransition, type ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ban, ChevronRight, Headphones, LogOut, MapPin, Phone, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { AppTextScaleRow } from "./app-text-scale";
import { LogoutSheet, SwitchTrack } from "./app-my-parts";
import { BossBanner } from "./app-boss-banner";
import { BossHead, BossScreen } from "./app-boss-parts";
import { BossShopSheet, type BossShop } from "./app-boss-shop-sheet";

/*
  앱 사장님 더보기(확정안 boss.tsx MoreTab, 12/10): 상호 · 대표와 숫자 셋(채용 · 게시 중 · 지원자) → 인증(휴대폰 · 사업자)
  → 업체 정보(공고 쓸 때 미리 채움, 시트) → 알림 설정 스위치 둘 → 글자 크기 → 내 계정(내 정보 · 고객센터 · 로그아웃) → 구직자 모드로 바꾸기.
  값은 (site)/employer/more/page.tsx 가, 저장은 넘겨받은 액션(shopAction · notifyAction)이 한다.
  시안과 다른 점: 사업자 확인 전이면 업체 정보 줄은 사업자 확인으로 보낸다(저장할 사업자가 없어서). 맨 아래 버전 대신 사장님 이용 규칙 링크(버전은 설정 화면).
*/

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

export interface BossMoreView {
  title: string;
  subtitle: string;
  stats: { hired: number; open: number; applicants: number };
  phoneVerified: boolean;
  /** 휴대폰 인증 줄이 갈 곳(인증 전이면 사장님 사업자 확인 화면의 인증 칸) */
  phoneHref: string;
  hasBusiness: boolean;
  shop: BossShop;
  notify: { newApplicant: boolean; deadline: boolean };
}

type Result = { error?: string };

export function AppBossMore({
  view,
  shopAction,
  notifyAction,
}: {
  view: BossMoreView;
  shopAction: (shop: BossShop) => Promise<Result>;
  notifyAction: (notify: { newApplicant: boolean; deadline: boolean }) => Promise<Result>;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [logout, setLogout] = useState(false);
  const [notify, setNotify] = useState(view.notify);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const [saving, start] = useTransition();

  const toggle = (k: "newApplicant" | "deadline") => {
    const before = notify;
    const next = { ...notify, [k]: !notify[k] };
    setNotify(next);
    setNotifyError(null);
    start(async () => {
      const r = await notifyAction(next);
      if (r.error) {
        setNotify(before);
        setNotifyError(r.error);
      }
    });
  };

  const shopRows: { icon: Icon; title: string; value: string }[] = [
    { icon: MapPin, title: "주소", value: view.shop.address },
    { icon: Phone, title: "대표 번호", value: view.shop.phone },
    { icon: UserRound, title: "공고 담당자", value: view.shop.contactName },
  ];

  return (
    <BossScreen>
      <BossHead title="더보기" />
      <div className="space-y-4 px-5 pt-4 pb-6">
        <section className="rounded-card bg-white p-5">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-500">
              <UserRound className="size-7" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title-3 font-semibold break-keep text-slate-900">{view.title}</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">{view.subtitle}</span>
            </span>
          </div>
          <ul className="mt-4 grid grid-cols-3 divide-x divide-slate-200 rounded-xl bg-baro-field py-3 text-center">
            {[
              { label: "채용", value: view.stats.hired },
              { label: "게시 중", value: view.stats.open },
              { label: "지원자", value: view.stats.applicants },
            ].map((s) => (
              <li key={s.label}>
                <span className="block text-title-2 font-bold text-slate-900">{s.value.toLocaleString("ko-KR")}</span>
                <span className="text-body-3 text-slate-600">{s.label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">인증</h2>
          <ul className="pb-2">
            <MoreRow href={view.phoneHref} icon={Smartphone} title="휴대폰 인증" value={view.phoneVerified ? "인증 완료" : "미인증"} strong={!view.phoneVerified} />
            <MoreRow href="/employer/register" icon={ShieldCheck} title="사업자 확인" value={view.hasBusiness ? "확인 완료" : "미확인"} strong={!view.hasBusiness} />
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">업체 정보</h2>
          <p className="px-5 text-body-2 break-keep text-slate-600">공고를 쓸 때 미리 채워 드려요.</p>
          <ul className="py-2">
            {shopRows.map(({ icon: IconC, title, value }) => {
              const body = (
                <>
                  <IconC className="size-6 shrink-0 text-slate-700" aria-hidden />
                  <span className="shrink-0 text-body-1 font-medium text-slate-900">{title}</span>
                  <span className={cn("min-w-0 flex-1 text-right text-body-2 break-keep", value ? "text-slate-600" : "font-semibold text-baro-blue-600")}>
                    {value || "입력하기"}
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
                </>
              );
              const cls = "flex min-h-14 w-full items-center gap-3 px-5 py-2 text-left";
              return (
                <li key={title}>
                  {view.hasBusiness ? (
                    <button type="button" onClick={() => setEditing(true)} className={cls}>
                      {body}
                    </button>
                  ) : (
                    <Link href="/employer/register" className={cls}>
                      {body}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">알림 설정</h2>
          <ul className="pb-2">
            {[
              { k: "newApplicant" as const, title: "새 지원자 알림", desc: "누가 지원하면 바로 알려 드려요" },
              { k: "deadline" as const, title: "마감 알림", desc: "마감이 3일 남은 공고를 사장님 알림에 보여 드려요" },
            ].map((r) => (
              <li key={r.k}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notify[r.k]}
                  disabled={saving || !view.hasBusiness}
                  onClick={() => toggle(r.k)}
                  className="flex w-full items-center gap-4 px-5 py-3.5 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-1 font-medium text-slate-900">{r.title}</span>
                    <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{r.desc}</span>
                  </span>
                  <SwitchTrack on={notify[r.k]} />
                </button>
              </li>
            ))}
          </ul>
          {notifyError && (
            <p role="alert" className="px-5 pb-4 text-body-2 font-semibold break-keep text-rose-600">
              {notifyError}
            </p>
          )}
        </section>

        {/* 확정안 12/10: 구직자 마이와 같은 기본 항목(글자 크기 · 내 정보 · 고객센터 · 로그아웃) */}
        <section className="rounded-card bg-white">
          <AppTextScaleRow />
        </section>

        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">내 계정</h2>
          <ul className="pb-2">
            <MoreRow href="/mypage/account" icon={UserRound} title="내 정보" />
            {/* 지원자 신고 · 차단(12/11 스토어 검수)에서 차단한 사람을 보고 풀 수 있는 곳 */}
            <MoreRow href="/employer/blocked" icon={Ban} title="차단한 지원자" />
            <MoreRow href="/support" icon={Headphones} title="고객센터" />
            <li>
              <button type="button" onClick={() => setLogout(true)} className="flex min-h-14 w-full items-center gap-3 px-5 py-2 text-left">
                <LogOut className="size-6 shrink-0 text-slate-700" aria-hidden />
                <span className="min-w-0 flex-1 text-body-1 font-medium text-slate-900">로그아웃</span>
                <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
              </button>
            </li>
          </ul>
        </section>
        {/* 확정안 12/9: 마이의 사장님 모드 배너와 짝인 카드 */}
        <BossBanner to="seeker" />
        {/* 누름 영역 44px 이상(스토어 검수 12/11: 글자 링크가 18px 높이였다) */}
        <p className="flex flex-wrap items-center gap-x-1.5 px-1 text-body-3 text-slate-500">
          <Link href="/terms" className="inline-flex min-h-11 items-center">이용약관</Link>
          <span aria-hidden>·</span>
          <Link href="/privacy" className="inline-flex min-h-11 items-center font-semibold text-slate-600">
            개인정보처리방침
          </Link>
          <span aria-hidden>·</span>
          <Link href="/employer/rules" className="inline-flex min-h-11 items-center">사장님 이용 규칙</Link>
        </p>
      </div>
      {logout && <LogoutSheet note="올린 공고와 지원자는 그대로 남아 있어요. 다시 로그인하면 이어서 볼 수 있어요." onClose={() => setLogout(false)} />}
      {editing && (
        <BossShopSheet
          initial={view.shop}
          saveAction={shopAction}
          onSaved={() => router.refresh()}
          onClose={() => setEditing(false)}
        />
      )}
    </BossScreen>
  );
}

function MoreRow({ href, icon: IconC, title, value, strong = false }: { href: string; icon: Icon; title: string; value?: string; strong?: boolean }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-3 px-5 py-2">
        <IconC className="size-6 shrink-0 text-slate-700" aria-hidden />
        <span className="min-w-0 flex-1 text-body-1 font-medium text-slate-900">{title}</span>
        {value && <span className={cn("shrink-0 text-body-2", strong ? "font-semibold text-baro-blue-600" : "text-slate-500")}>{value}</span>}
        <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
      </Link>
    </li>
  );
}
