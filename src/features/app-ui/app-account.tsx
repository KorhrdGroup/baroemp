"use client";

import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Check, KeyRound, Megaphone, ShieldCheck } from "lucide-react";
import { updateAccountAction, type AccountFormState } from "@/features/profile/account-actions";
import { setMarketingConsentAction } from "@/features/profile/marketing-consent-actions";
import { withdrawAction } from "@/features/profile/withdraw-actions";
import { cn } from "@/lib/utils";
import { formatPhoneInput, isValidKoreanPhone, normalizePhone } from "@/lib/utils/phone";
import { AppScreenHeader } from "./app-screen-header";
import { AppSheet } from "./app-sheet";

/*
  앱 내 정보 · 탈퇴(확정안 my.tsx AccountScreen · AccountForm · WithdrawSheet, 12/8 3차). (site)/mypage/account/page.tsx 가 앱 요청일 때만 그린다.
  저장 · 검사 · 탈퇴는 웹 내 정보와 같은 액션(updateAccountAction · setMarketingConsentAction · withdrawAction — 애플 토큰 철회 · 떠나는 이유 기록 포함)을 그대로 쓰고 모양만 확정안.
  - 이름 · 휴대전화(번호 꼴 확인) · 이메일(못 바꿈) · 로그인 방식, 아래 붙은 "저장하기"
  - "인증 완료": 교육포인트 문자 인증(point_phones)을 마친 번호와 지금 칸의 번호가 같을 때만
  - 마케팅 정보 · 알림톡 받기 스위치(웹 MarketingConsentSwitch 와 같은 저장)
  - 탈퇴하기 → 떠나는 이유 시트(이유 칩 여섯 + 자유 입력, 웹과 같은 말). 설정의 "회원 탈퇴"(?withdraw=1)는 시트를 바로 연다
*/

const REASONS = ["원하는 공고가 없어요", "알림이 너무 자주 와요", "쓰기가 어려워요", "개인정보가 걱정돼요", "취업에 성공했어요", "기타"];

const initialState: AccountFormState = {};
const noop = () => () => {};
/** 브라우저에서 그린 뒤에만 참(시트는 body 에 그려 서버에서는 그릴 수 없다) */
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

export interface AppAccountProfile {
  name: string;
  phone: string;
  email: string;
  marketingConsent: boolean;
}

export function AppAccount({
  profile,
  loginMethod,
  verifiedPhone,
  withdraw = false,
}: {
  profile: AppAccountProfile;
  /** "카카오" · "네이버" · "Apple" · "이메일" */
  loginMethod: string;
  /** 문자 인증한 번호(없으면 null, 모르면 undefined) */
  verifiedPhone: string | null | undefined;
  withdraw?: boolean;
}) {
  const [state, formAction, pending] = useActionState(updateAccountAction, initialState);
  // 마지막으로 저장된 값. 저장이 끝나면 칸의 값으로 바꾼다(그래야 "바꾼 게 없음" · 인증 표시가 맞다)
  const [base, setBase] = useState({ name: profile.name, phone: formatPhoneInput(profile.phone) });
  const [name, setName] = useState(base.name);
  const [phone, setPhone] = useState(base.phone);
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.success) setBase({ name: name.trim(), phone });
  }
  const [leaving, setLeaving] = useState(withdraw);
  const router = useRouter();
  const pathname = usePathname();
  const hydrated = useHydrated();

  const changed = name.trim() !== base.name || phone !== base.phone;
  // 웹 저장과 같은 검사(updateAccountAction): 이름 2자 이상, 번호는 비우거나 01x 꼴
  const nameOk = name.trim().length >= 2;
  const phoneOk = phone === "" || isValidKoreanPhone(phone);
  const verified = Boolean(verifiedPhone && phone && normalizePhone(phone) === normalizePhone(verifiedPhone));
  const field =
    "mt-2 h-14 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 font-medium text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none disabled:bg-baro-field disabled:text-slate-500";
  const label = "block text-body-1 font-semibold text-slate-900";

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
      {/* 확정안 내 정보 머리는 "← 뒤로"(마이 · 설정 두 곳에서 온다) */}
      <AppScreenHeader />
      <div className="flex-1 space-y-4 px-5 pb-6">
        <div className="px-1">
          <h1 className="text-title-1 font-bold tracking-[-0.02em] text-slate-900">내 정보</h1>
          <p className="mt-1 text-body-2 text-slate-600">연락받을 정보와 소식 받기를 고칠 수 있어요.</p>
        </div>

        <form id="app-account-form" action={formAction} className="space-y-6 rounded-card bg-white p-5">
          {state.success && !changed && (
            <p role="status" className="flex items-center gap-2 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold text-slate-800">
              <Check className="size-5" aria-hidden />
              바꾼 내용을 저장했어요.
            </p>
          )}
          {state.error && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-body-2 font-medium text-baro-danger">
              {state.error}
            </p>
          )}
          <label className="block">
            <span className={label}>이름</span>
            {/* 저장하는 동안은 못 고친다 — 고치면 저장 뒤 "바꾼 게 없음" 기준이 실제 저장값과 어긋난다(12/8 리뷰) */}
            <input name="name" value={name} onChange={(e) => setName(e.target.value)} readOnly={pending} autoComplete="name" className={field} />
            {!nameOk ? (
              <span className="mt-1.5 block text-body-2 text-baro-danger">이름을 2자 이상 적어 주세요.</span>
            ) : (
              state.fieldErrors?.name && <span className="mt-1.5 block text-body-2 text-baro-danger">{state.fieldErrors.name}</span>
            )}
          </label>
          <label className="block">
            <span className="flex items-center justify-between gap-2">
              <span className={label}>휴대전화번호</span>
              {verified && (
                <span className="inline-flex items-center gap-1 text-body-3 font-semibold text-slate-700">
                  <ShieldCheck className="size-4" aria-hidden />
                  인증 완료
                </span>
              )}
            </span>
            <input
              name="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
              readOnly={pending}
              inputMode="tel"
              autoComplete="tel"
              placeholder="010-1234-5678"
              className={field}
            />
            {!phoneOk ? (
              <span className="mt-1.5 block text-body-2 text-baro-danger">휴대폰 번호를 끝까지 적어 주세요.</span>
            ) : state.fieldErrors?.phone ? (
              <span className="mt-1.5 block text-body-2 text-baro-danger">{state.fieldErrors.phone}</span>
            ) : (
              <span className="mt-1.5 block text-body-2 text-slate-600">공고 알림도 이 번호로 보내드려요.</span>
            )}
          </label>
          <label className="block">
            <span className={label}>이메일</span>
            <input value={profile.email} disabled className={field} />
            <span className="mt-1.5 block text-body-2 text-slate-600">이메일은 바꿀 수 없어요.</span>
          </label>
          <p className="flex items-center gap-2 text-body-2 text-slate-600">
            <KeyRound className="size-4" aria-hidden />
            {loginMethod}로 로그인했어요
          </p>
        </form>

        <section className="rounded-card bg-white">
          <MarketingRow initial={profile.marketingConsent} />
        </section>

        {/* 되돌릴 수 없는 일이라 카드 밖 오른쪽 아래에 작게(웹과 같게) */}
        <div className="flex justify-end">
          <button type="button" onClick={() => setLeaving(true)} className="h-11 px-2 text-body-2 font-medium text-slate-500 underline underline-offset-4">
            탈퇴하기
          </button>
        </div>
      </div>

      <div className="sticky bottom-0 z-30 bg-baro-field px-5 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <button
          type="submit"
          form="app-account-form"
          disabled={!changed || !nameOk || !phoneOk || pending}
          aria-busy={pending}
          className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
        >
          {pending ? "저장하는 중…" : "저장하기"}
        </button>
      </div>
      {leaving && hydrated && (
        <WithdrawSheet
          onClose={() => {
            setLeaving(false);
            // 설정에서 ?withdraw=1 로 열었으면 주소에서 뗀다. replaceState 만 하면 Next 가 기억한 화면(withdraw=1)이 남아
            // 다른 화면에 갔다 뒤로 오면 시트가 다시 떴다 → router.replace 로 Next 에도 알린다(12/8 리뷰)
            if (window.location.search.includes("withdraw=")) router.replace(pathname, { scroll: false });
          }}
        />
      )}
    </div>
  );
}

/** 마케팅 정보 · 알림톡 받기(확정안 SwitchRow). 누르는 즉시 바뀐 모양, 저장 실패면 되돌린다(웹 MarketingConsentSwitch 와 같다) */
function MarketingRow({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [pending, startTransition] = useTransition();
  const toggle = () => {
    const next = !on;
    setOn(next);
    startTransition(async () => {
      try {
        setOn((await setMarketingConsentAction({ consent: next })).consent);
      } catch {
        setOn(!next);
      }
    });
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={pending}
      onClick={toggle}
      className="@container flex w-full items-center gap-4 px-5 py-4 text-left"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700 @max-[19em]:hidden">
        <Megaphone className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-1 font-semibold text-slate-900">마케팅 정보 · 알림톡 받기</span>
        <span className="mt-0.5 block text-body-2 break-keep text-slate-600">지원금 · 교육 · 서비스 소식을 카카오톡으로 받아요.</span>
      </span>
      <span aria-hidden className={cn("relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-baro-blue" : "bg-slate-300")}>
        <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform", on ? "translate-x-5.5" : "translate-x-0.5")} />
      </span>
    </button>
  );
}

/** 탈퇴 시트(확정안 WithdrawSheet). 웹 탈퇴 창과 같은 말 · 같은 이유 · 같은 액션. 처리하는 동안은 닫히지 않는다 */
function WithdrawSheet({ onClose }: { onClose: () => void }) {
  const [reason, setReason] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const leave = () => {
    setError(null);
    startTransition(async () => {
      // 성공하면 액션이 첫 화면으로 보낸다(redirect). 실패만 여기로 돌아온다
      const result = await withdrawAction({ reason: reason ?? undefined, detail: detail.trim() || undefined });
      if (result?.error) setError(result.error);
    });
  };

  return (
    <AppSheet label="탈퇴하기" onClose={onClose} locked={pending} className="max-h-[90dvh] overflow-y-auto px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold text-slate-900">정말 탈퇴하시겠어요?</h2>
          <p className="mt-1.5 text-body-2 break-keep text-slate-700">
            계정과 함께 이력서·자기소개서, 찜한 일자리·지원제도, 직업진단·지원금 진단 결과가 모두 삭제돼요. 삭제한 정보는 되돌릴 수 없어요.
          </p>
          <p className="mt-5 text-body-1 font-semibold text-slate-900">
            떠나시는 이유를 알려주시겠어요? <span className="font-medium text-slate-500">(선택)</span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={reason === r}
                disabled={pending}
                onClick={() => setReason(reason === r ? null : r)}
                className={cn(
                  "h-11 rounded-full border px-4 text-body-2",
                  reason === r ? "border-slate-800 bg-slate-800 font-semibold text-white" : "border-slate-300 bg-white font-medium text-slate-800",
                )}
              >
                {r}
              </button>
            ))}
          </div>
          <textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            rows={2}
            maxLength={300}
            disabled={pending}
            aria-label="더 하고 싶은 말"
            placeholder="더 하고 싶은 말씀이 있다면 적어주세요."
            className="mt-3 w-full resize-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-body-1 font-medium text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:outline-none"
          />
          {error && (
            <p role="alert" className="mt-3 text-body-2 font-medium text-baro-danger">
              {error}
            </p>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={close} disabled={pending} className="h-14 rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-800">
              돌아가기
            </button>
            <button
              type="button"
              onClick={leave}
              disabled={pending}
              aria-busy={pending}
              className={cn("h-14 rounded-xl bg-baro-danger text-body-1 font-semibold text-white", pending && "opacity-60")}
            >
              {pending ? "처리하는 중…" : "탈퇴하기"}
            </button>
          </div>
        </>
      )}
    </AppSheet>
  );
}

/** 프로필을 못 읽었을 때(앱 모양 안에서 알린다) */
export function AppAccountUnavailable() {
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      {/* 확정안 내 정보 머리는 "← 뒤로"(마이 · 설정 두 곳에서 온다) */}
      <AppScreenHeader />
      <div className="px-5 pb-10">
        <h1 className="px-1 text-title-1 font-bold tracking-[-0.02em] text-slate-900">내 정보</h1>
        <p className="mt-4 rounded-card bg-white p-5 text-body-1 break-keep text-slate-700">내 정보를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
      </div>
    </div>
  );
}
