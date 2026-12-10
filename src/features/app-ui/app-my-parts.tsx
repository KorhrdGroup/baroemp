"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, LogOut, X } from "lucide-react";
import { usePushState } from "@/features/app-shell/app-push-setting";
import { signOutAction } from "@/features/auth/auth-actions";
import { JobAlertSettingsForm } from "@/features/mypage/job-alert-settings-form";
import { useJobAlertSwitches } from "@/features/mypage/use-job-alert-switches";
import { CHECK_IN_LABEL } from "@/features/points/points-toast";
import { cn } from "@/lib/utils";
import type { JobAlertSettings } from "@/services/job-alert.service";
import { AppArt } from "./app-art";
import { usePointsEarned } from "./app-home-parts";
import { MY_ROW_CLASS, MyRowBody } from "./app-my-row";
import { AppSheet } from "./app-sheet";

/*
  앱 마이(app-my.tsx)에서 누르면 바뀌는 조각: 교육포인트 잔액 · 알림 카드(스위치 넷) · 로그아웃 줄과 확인 시트.
  모양은 확정안 my.tsx(MyHome · Switch · MiniSwitchRow · LinkRow · LogoutSheet), 저장은 웹 마이와 같은 액션 · 규칙.
*/

/** 노란 동전 P(교육포인트 표시, 확정안 activity.tsx Coin). 포인트 숫자 앞에만 쓰는, 파랑 말고 유일한 색 */
/** className: 크기를 바꿀 때(내 교육포인트 화면은 확정안대로 size-8) */
export function MyCoin({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#FFC233] text-body-3 font-bold text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.12)]",
        className,
      )}
    >
      P
    </span>
  );
}

/**
 * 교육포인트 카드 안의 출석 줄(확정안 my.tsx MyHome 12/8): 늘 출석 체크 화면(/mypage/attendance)으로 간다 — 출석 · 휴대폰 인증 안내 · 달력이 다 거기 있다.
 * 위 작은 파란 글씨에 받는 것, 아래 굵은 글씨에 할 일. 마이에 있는 동안 출석 알림을 받으면 "오늘 출석 완료"로 바꾼다.
 */
export function MyAttendRow({ checkedToday, amount, verified }: { checkedToday: boolean; amount: number; verified: boolean }) {
  const [justChecked, setJustChecked] = useState(false);
  usePointsEarned((_, label) => {
    if (label === CHECK_IN_LABEL) setJustChecked(true);
  });
  const checked = checkedToday || justChecked;
  const p = `${amount.toLocaleString("ko-KR")}P`;
  // \u00a0: 좁은 칸에서 "오늘 / 출석하면"으로 갈라지지 않게(확정안과 같은 말)
  const eyebrow = checked ? "내일 또 만나요" : verified ? `오늘\u00a0출석하면 ${p}` : `휴대폰 인증하면 출석마다 ${p}`;
  return (
    <Link href="/mypage/attendance" className="mt-2 flex items-center gap-3 rounded-xl bg-baro-field px-4 py-3">
      {/* 큰 글씨: "오늘 / 출석하면 300P"로 갈라져 그림을 조금 줄여 한 줄에(확정안 12/8) */}
      <AppArt name="calendar" className="size-10 shrink-0 [html[data-ah-big]_&]:size-8" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-3 font-semibold text-baro-blue-600">{eyebrow}</span>
        <span className="block text-body-1 font-semibold text-slate-900">{checked ? "오늘 출석 완료" : "출석 체크하기"}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </Link>
  );
}

/**
 * 내 교육포인트 잔액. 마이에 있는 동안 출석 등으로 쌓이면 바로 더해 보이고 화면 데이터도 새로 받는다(홈 ActivityStrip 과 같은 방식).
 * 부모가 key 로 새 잔액마다 새로 그린다.
 */
export function MyPointsAmount({ balance }: { balance: number }) {
  const router = useRouter();
  const [added, setAdded] = useState(0);
  usePointsEarned((amount) => {
    setAdded((a) => a + amount);
    router.refresh();
  });
  return <>{(balance + added).toLocaleString("ko-KR")}P</>;
}

/** 켜짐 · 꺼짐 모양만(확정안 Switch). 누르는 일은 감싼 단추가 맡는다. 사장님 더보기 알림 설정(app-boss-more)도 쓴다 */
export function SwitchTrack({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={cn("relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-baro-blue" : "bg-slate-300")}>
      <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform", on ? "translate-x-5.5" : "translate-x-0.5")} />
    </span>
  );
}

/** 제목 한 줄 + 스위치(확정안 MiniSwitchRow). note 는 제목 옆에 옅게, extra 는 스위치 앞(조건 바꾸기 등) */
function MiniSwitchRow({
  title,
  note,
  on,
  disabled,
  onClick,
  extra,
  hint,
}: {
  title: string;
  note?: string;
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  extra?: ReactNode;
  hint?: string | null;
}) {
  return (
    <li>
      <div className="flex min-h-13 items-center gap-1 pr-5">
        {extra ? (
          // 옆에 "바꾸기"가 붙으면 스위치는 오른쪽 하나만(제목까지 스위치면 화면 읽기에서 두 번 읽히고, 제목만 눌러도 꺼진다. 12/8 리뷰)
          <>
            <span className="min-w-0 flex-1 truncate py-2 pl-5 text-body-1 font-medium text-slate-900">
              {title}
              {note && <span className="ml-1.5 text-body-2 text-slate-500">{note}</span>}
            </span>
            {extra}
            <button type="button" role="switch" aria-checked={on} aria-label={title} disabled={disabled} onClick={onClick} className="flex h-11 items-center">
              <SwitchTrack on={on} />
            </button>
          </>
        ) : (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            disabled={disabled}
            onClick={onClick}
            className="flex min-h-13 min-w-0 flex-1 items-center gap-3 py-2 pl-5 text-left"
          >
            <span className="min-w-0 flex-1 truncate text-body-1 font-medium text-slate-900">
              {title}
              {note && <span className="ml-1.5 text-body-2 text-slate-500">{note}</span>}
            </span>
            <SwitchTrack on={on} />
          </button>
        )}
      </div>
      {hint && <p className="-mt-1 px-5 pb-2 text-body-3 break-keep text-slate-600">{hint}</p>}
    </li>
  );
}

/**
 * 알림 카드(확정안 MyHome 알림 칸). "알림 모두 받기"(카톡 공고 알림 + 교육 · 이벤트 소식을 함께 켬) 아래에 미니 스위치 셋.
 * - 휴대폰 알림: 앱 푸시 허용(AppPushSetting 과 같은 상태). 앱 안에서만 보인다. 허용은 휴대폰이 묻고, 끄기 · 거절 뒤 켜기는 휴대폰 설정에서만 된다.
 * - 카카오톡 공고 알림 · 교육 · 이벤트 소식(광고): 웹 마이 JobAlertPanel 과 같은 저장 규칙(use-job-alert-switches).
 * 받은 알림(알림함)은 뒤 차례라 머리줄의 "받은 알림 ›"은 아직 두지 않는다.
 */
export function MyAlertsCard({
  settings,
  marketingConsent,
  suggestedRegion,
  recentJobCount,
}: {
  settings: JobAlertSettings;
  marketingConsent: boolean;
  suggestedRegion?: string;
  /** 알림 조건(없으면 희망 지역)으로 최근 일주일 올라온 새 공고 수(countRecentJobsForAlert) */
  recentJobCount: number;
}) {
  const { open, setOpen, error, pending, jobOn, marketingOn, allOn, toggleJob, toggleAll, toggleMarketing } = useJobAlertSwitches({
    settings,
    marketingConsent,
    suggestedRegion,
  });
  const push = usePushState();
  const [pushHint, setPushHint] = useState<string | null>(null);

  const onPush = () => {
    if (push.state === "prompt") {
      setPushHint(null);
      void push.turnOn().then((next) => {
        if (next === "denied") setPushHint("휴대폰 설정 > 알림 > 한평생 바로취업에서 켤 수 있어요.");
      });
      return;
    }
    // 이미 허용했거나 거절한 뒤에는 앱 안에서 바꿀 수 없다(휴대폰이 정한다). 어디서 바꾸는지 알려 준다
    if (push.state === "granted") setPushHint("휴대폰 설정 > 알림 > 한평생 바로취업에서 끌 수 있어요.");
    else if (push.state === "denied") setPushHint("휴대폰 설정 > 알림 > 한평생 바로취업에서 켤 수 있어요.");
  };

  return (
    <section id="alerts" className="scroll-mt-20 rounded-card bg-white">
      {/* 머리 여백은 확정안(pt-3 + 44px 줄)과 같게. 확정안 오른쪽 "받은 알림 ›"은 알림함이 생길 때 */}
      <div className="flex min-h-11 items-center justify-between pt-3 pr-2 pl-5 box-content">
        <h2 className="text-title-3 font-semibold text-slate-900">알림</h2>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={allOn}
        disabled={pending}
        onClick={toggleAll}
        className={cn("mx-2 mt-1 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-3 text-left", !allOn && "bg-[#EEF3FC]")}
      >
        <AppArt name="bell" className="size-11 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-semibold text-slate-900">알림 모두 받기</span>
          <span className="block text-body-2 break-keep text-slate-700">
            {allOn
              ? "모두 받고 있어요"
              : recentJobCount > 0
                ? `내 조건 새 공고 일주일에 ${recentJobCount.toLocaleString("ko-KR")}건`
                : "새 공고도, 교육 혜택 소식도 놓치지 않아요"}
          </span>
        </span>
        <SwitchTrack on={allOn} />
      </button>
      {/* 간결하게(확정안 12/7): 아이콘 · 설명 없이 제목과 스위치만. 광고성 정보는 "광고"를 옅게 붙인다 */}
      <ul className="pb-1">
        {push.state !== "hidden" && (
          <MiniSwitchRow title="휴대폰 알림" on={push.state === "granted"} disabled={push.state === "busy"} onClick={onPush} hint={pushHint} />
        )}
        <MiniSwitchRow
          title="카카오톡 공고 알림"
          on={jobOn}
          disabled={pending}
          onClick={toggleJob}
          // 켜 둔 회원이 받을 지역 · 직종을 바꿀 길(웹 마이의 "바꾸기"와 같은 판). 확정안에는 없지만 없으면 앱에서 조건을 못 바꾼다
          extra={
            jobOn ? (
              <button type="button" onClick={() => setOpen(true)} className="h-11 shrink-0 px-2 text-body-2 font-medium text-slate-700 underline underline-offset-4">
                바꾸기
              </button>
            ) : undefined
          }
        />
        <MiniSwitchRow title="교육 · 이벤트 소식" note="광고" on={marketingOn} disabled={pending} onClick={toggleMarketing} />
      </ul>
      {error && <p className="px-5 pb-4 text-body-3 font-medium text-red-600">{error}</p>}

      {open && (
        <AppSheet label="공고 알림 조건" onClose={() => setOpen(false)} className="flex max-h-[88dvh] flex-col pb-[env(safe-area-inset-bottom)]">
          {(close) => (
            <>
              <div className="flex items-start gap-3 px-5 pt-6 pb-4">
                <div className="min-w-0 flex-1">
                  <h2 className="text-title-3 font-semibold text-slate-900">어떤 공고를 받을까요?</h2>
                  <p className="mt-1.5 text-body-2 break-keep text-slate-700">고른 조건의 새 공고를 매일 아침 10시에 카카오톡으로 하루 1건 보내드려요.</p>
                </div>
                <button
                  type="button"
                  aria-label="닫기"
                  onClick={close}
                  className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-600"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </div>
              <JobAlertSettingsForm initial={settings} suggestedRegion={suggestedRegion} onSaved={close} />
            </>
          )}
        </AppSheet>
      )}
    </section>
  );
}

/** 로그아웃 줄. 누르면 확인 시트(확정안 LogoutSheet), 확인하면 웹과 같은 로그아웃(signOutAction: 세션 끝 · 이 기기 알림을 회원에서 뗌 → 홈) */
export function MyLogoutRow() {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" onClick={() => setOpen(true)} className={MY_ROW_CLASS}>
        <MyRowBody icon={LogOut} title="로그아웃" />
      </button>
      {open && <LogoutSheet onClose={() => setOpen(false)} />}
    </li>
  );
}

/** 로그아웃 확인 시트. 사장님 더보기(app-boss-more)도 자기 줄 모양으로 연다 */
export function LogoutSheet({
  onClose,
  note = "찜한 공고와 교육포인트는 그대로 남아 있어요. 다시 로그인하면 이어서 볼 수 있어요.",
}: {
  onClose: () => void;
  note?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <AppSheet label="로그아웃" onClose={onClose} locked={busy} className="px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold text-slate-900">로그아웃할까요?</h2>
          <p className="mt-1.5 text-body-2 break-keep text-slate-700">{note}</p>
          <form action={signOutAction} onSubmit={() => setBusy(true)} className="mt-6 grid grid-cols-2 gap-2">
            <button type="button" onClick={close} disabled={busy} className="h-14 rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-800">
              취소
            </button>
            <button type="submit" disabled={busy} aria-busy={busy} className={cn("h-14 rounded-xl bg-slate-800 text-body-1 font-semibold text-white", busy && "opacity-60")}>
              로그아웃
            </button>
          </form>
        </>
      )}
    </AppSheet>
  );
}
