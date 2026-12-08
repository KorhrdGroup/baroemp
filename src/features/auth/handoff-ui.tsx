/** 디자이너 핸드오프(handoff/auth/ui.tsx) 이식. 배경·버튼·플레이스홀더는 기존 사이트 톤(slate/brand-blue)으로 맞췄다. */
"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Eye, EyeOff } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";
import { formatPhoneInput } from "@/lib/utils/phone";
import { sendPhoneCodeAction, verifyPhoneCodeAction } from "./phone-verification-actions";
import type { PhoneVerificationPurpose } from "@/types";
import { isNativeLoginAvailable, loginWithNative, type NativeLoginProvider } from "@/features/app-shell/app-native-login";

/* 인증 화면 공통 UI. 모바일: 카드가 화면 폭에 맞춰 늘어나고 좌우 여백만 유지 */

export function AuthShell({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // /draft3 색 구성 (globals.css .draft3-theme): 옅은 회색 바탕에 흰 카드(모서리 20px, 테두리 · 그림자 없음).
    <div className="draft3-theme flex min-h-[calc(100vh-4rem)] w-full justify-center bg-baro-page px-4.5 py-8 sm:py-14">
      <div className="w-full max-w-[460px]">
        <div className="rounded-card bg-white px-6 py-8 sm:px-12 sm:py-12">
          {children}
        </div>
      </div>
    </div>
  );
}

export function BrandMark() {
  return (
    <div className="mb-7 flex items-center sm:mb-8">
      <Logo height={26} priority />
    </div>
  );
}

export function PageTitle({
  title,
  desc,
}: {
  title: string;
  desc?: React.ReactNode;
}) {
  return (
    <div className="mb-7 sm:mb-8">
      <h1 className="m-0 text-[26px] sm:text-[29px] font-extrabold leading-[1.3] tracking-[-0.02em] break-keep text-slate-900">
        {title}
      </h1>
      {desc ? (
        <p className="mt-2.5 mb-0 text-body-3 leading-[1.6] font-medium break-keep text-slate-600">
          {desc}
        </p>
      ) : null}
    </div>
  );
}

export function Label({
  children,
  htmlFor,
}: {
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-[9px] block text-body-3 font-semibold text-slate-900"
    >
      {children}
    </label>
  );
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean;
};

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  function Input({ invalid, className = "", ...props }, ref) {
    return (
      <input
        ref={ref}
        {...props}
        className={cn(
          "h-14 w-full min-w-0 rounded-xl px-[18px] text-body-2 font-medium text-slate-900 outline-none",
          "placeholder:text-slate-500 transition-shadow",
          invalid
            ? "border-[1.5px] border-[#e5484d] bg-white"
            : "border-[1.5px] border-slate-300 bg-white focus:border-brand-blue-400 focus:ring-2 focus:ring-baro-blue/20",
          className,
        )}
      />
    );
  }
);

/** 비밀번호 입력. 눈 아이콘으로 입력값을 잠시 확인할 수 있다(오타 확인용). */
export function PasswordInput({ className, ...props }: InputProps) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-12", className)} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "비밀번호 숨기기" : "비밀번호 표시"}
        className="tap-44 absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-600 transition-colors hover:text-slate-600"
      >
        {visible ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
      </button>
    </div>
  );
}

/**
 * 입력 + 보조 동작 버튼(인증/중복확인).
 * 버튼을 입력창 밖에 두면 큰 상자가 하나 더 생겨 시선을 뺏으므로, 입력창 안쪽 오른쪽에 작은 pill로 넣는다.
 */
export function InputWithAction({
  action,
  onAction,
  inputProps,
}: {
  action: string;
  onAction?: () => void;
  inputProps: InputProps;
}) {
  return (
    <div className="relative">
      <Input {...inputProps} className={cn("pr-[92px]", inputProps.className)} />
      <FieldActionButton onClick={onAction} disabled={inputProps.disabled}>
        {action}
      </FieldActionButton>
    </div>
  );
}

/** 입력창 안쪽 오른쪽에 겹쳐 놓는 작은 보조 버튼. */
export function FieldActionButton({
  children,
  tone = "default",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "default" | "ok" }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "absolute right-2 top-1/2 h-10 -translate-y-1/2 whitespace-nowrap rounded-lg px-3.5",
        "text-body-3 font-semibold transition-colors",
        // 눌러야 진행되는 버튼이라 평소에도 활성 상태로 보이게 채워 둔다 (회색이면 비활성으로 읽힌다).
        tone === "ok"
          ? "bg-emerald-50 text-emerald-600"
          : "bg-brand-blue-400 text-white hover:bg-brand-blue-600 disabled:bg-slate-200 disabled:text-slate-500",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function HelpText({
  tone = "muted",
  children,
}: {
  tone?: "muted" | "ok" | "error";
  children: React.ReactNode;
}) {
  const color =
    tone === "ok"
      ? "text-[#0f9d58]"
      : tone === "error"
      ? "text-[#e5484d]"
      : "text-slate-600";
  return (
    <p className={`mt-[9px] mb-0 text-body-3 font-medium break-keep ${color}`}>{children}</p>
  );
}

export function PrimaryButton({
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className="h-[58px] w-full rounded-xl bg-brand-blue-400 text-body-2 font-semibold text-white transition-colors hover:bg-brand-blue-600 disabled:bg-slate-300 disabled:text-white"
    >
      {children}
    </button>
  );
}

/**
 * 앱 안이면 카카오톡 · 네이버 앱으로 바로 로그인한다(다른 앱들처럼 "동의" 한 번). 웹 브라우저이거나 그 로그인이 든
 * 앱 빌드가 아니면 onClick 이 아무것도 하지 않아 링크(웹 로그인)가 그대로 열린다.
 * q = 웹 로그인으로 넘어갈 때 붙일 "?next=…"(없으면 ""). 앱 로그인 시트(app-ui/app-login-sheet.tsx)도 같은 길을 쓴다.
 */
export function useNativeLogin(provider: NativeLoginProvider, q: string) {
  const [busy, setBusy] = React.useState(false);
  // 토큰을 받아 서버 확인 중이면 true. 이때는 아래 타이머가 단추를 풀지 않는다(두 번 로그인 방지).
  const serverStep = React.useRef(false);
  // 누를 때마다 번호를 올린다. 잠금이 타이머로 풀린 뒤 늦게 돌아온 이전 요청의 실패 · 대체 결과는 무시한다.
  const attempt = React.useRef(0);

  /*
    카카오톡 · 네이버 앱으로 넘어갔다가 "동의"도 "취소"도 없이 그냥 돌아오면 SDK 가 결과를 주지 않을 수 있다.
    그러면 버튼이 계속 잠기므로, 화면으로 돌아오고 2초가 지나도 결과가 없으면 잠금을 푼다.
  */
  React.useEffect(() => {
    if (!busy) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!serverStep.current) {
          attempt.current += 1;
          setBusy(false);
        }
      }, 2000);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(timer);
    };
  }, [busy]);

  const onClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isNativeLoginAvailable(provider)) return;
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    serverStep.current = false;
    const mine = ++attempt.current;
    // 웹 로그인으로 넘길 때와 같은 next 를 앱 로그인에도 넘긴다(앱이면 로그인 뒤 그 화면으로)
    const next = new URLSearchParams(q).get("next") ?? undefined;
    void loginWithNative(
      provider,
      () => {
        serverStep.current = true;
      },
      next,
    ).then((outcome) => {
      serverStep.current = false;
      // 로그인이 실제로 됐으면(세션 쿠키가 생김) 늦게 왔어도 이동한다. 그 밖의 늦은 결과는 버린다.
      if (outcome.kind === "done") {
        // 로그인 화면을 기록에 남기지 않는다(앱에서 밀어 뒤로 가도 로그인 화면으로 돌아가지 않게)
        window.location.replace(outcome.redirect);
        return;
      }
      if (mine !== attempt.current) return;
      if (outcome.kind === "fallback") {
        window.location.assign(`/auth/login/${provider}${q}`);
        return;
      }
      setBusy(false);
      if (outcome.kind === "failed") {
        window.location.assign(
          outcome.reason === "signin"
            ? `/login?error=social_signin_failed&provider=${provider}`
            : `/login?error=social_profile_failed&provider=${provider}&reason=${encodeURIComponent(outcome.reason)}`,
        );
      }
    });
  };

  return { busy, onClick };
}

export function SocialButtons({ next, apple = false }: { next?: string; apple?: boolean }) {
  const q = next ? `?next=${encodeURIComponent(next)}` : "";
  const kakaoLogin = useNativeLogin("kakao", q);
  const naverLogin = useNativeLogin("naver", q);
  const appleLogin = useNativeLogin("apple", q);
  // 한쪽 로그인이 진행 중이면 다른 쪽 단추도 막는다(둘이 겹쳐 나중 결과로 엉뚱하게 이동하지 않게).
  const anyBusy = kakaoLogin.busy || naverLogin.busy || appleLogin.busy;
  const guard =
    (onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (anyBusy) {
        e.preventDefault();
        return;
      }
      onClick(e);
    };
  const kakao = { busy: kakaoLogin.busy, onClick: guard(kakaoLogin.onClick) };
  const naver = { busy: naverLogin.busy, onClick: guard(naverLogin.onClick) };
  const appleBtn = { busy: appleLogin.busy, onClick: guard(appleLogin.onClick) };

  return (
    // OAuth 시작은 서버 라우트로 이동하는 전체 페이지 네비게이션이라 <a>가 맞다.
    <div className="mt-4 flex flex-col gap-2">
      <a
        href={`/auth/login/naver${q}`}
        onClick={naver.onClick}
        aria-busy={naver.busy}
        className={cn(
          "flex h-14 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#03C75A] text-body-3 font-semibold text-white transition-colors hover:bg-[#02B351]",
          naver.busy && "pointer-events-none opacity-60",
        )}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" className="size-3.5" fill="currentColor">
          <path d="M13.5 10.7 6.2 0H0v20h6.5V9.3L13.8 20H20V0h-6.5z" />
        </svg>
        네이버 로그인/회원가입
      </a>
      <a
        href={`/auth/login/kakao${q}`}
        onClick={kakao.onClick}
        aria-busy={kakao.busy}
        className={cn(
          "flex h-14 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#FEE500] text-body-3 font-semibold text-[#191600] transition-colors hover:bg-[#F2DA00]",
          kakao.busy && "pointer-events-none opacity-60",
        )}
      >
        {/*
          네이버 N 은 상자를 꽉 채우고 카카오 말풍선은 위쪽에 몰려 있어, 같은 크기로 두면
          카카오만 작고 높아 보인다. 한 단계 키우고 반 픽셀 내려 두 줄의 눈높이를 맞춘다.
        */}
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px] translate-y-[0.5px]" fill="currentColor">
          <path d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.9 5.3 4.7 6.7-.2.7-.7 2.6-.8 3-.1.5.2.5.4.4.2-.1 2.7-1.8 3.8-2.6.6.1 1.2.1 1.9.1 5.5 0 10-3.6 10-8s-4.5-8-10-8z" />
        </svg>
        카카오 로그인/회원가입
      </a>
      {/*
        애플 로그인: 앱스토어 심사가 카카오 · 네이버와 함께 요구한다. 애플 안내서대로 검은 바탕 · 흰 사과.
        서버에 애플 키가 없으면(apple=false) 보이지 않는다.
      */}
      {apple && (
        <a
          href={`/auth/login/apple${q}`}
          onClick={appleBtn.onClick}
          aria-busy={appleBtn.busy}
          className={cn(
            "flex h-14 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-black text-body-3 font-semibold text-white transition-colors hover:bg-slate-800",
            appleBtn.busy && "pointer-events-none opacity-60",
          )}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[18px] -translate-y-[1px]" fill="currentColor">
            <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.86-.76-1.47.02-2.83.86-3.59 2.17-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.24 2.73 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.41 1.2-2.47-.03-.01-2.3-.88-2.32-3.51zM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22z" />
          </svg>
          Apple로 로그인/회원가입
        </a>
      )}
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  strong,
  children,
  right,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  strong?: boolean;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={[
          "flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md text-[12px] leading-none",
          checked
            ? "bg-baro-blue text-white"
            : "border-[1.5px] border-slate-300 text-transparent",
        ].join(" ")}
      >
        <Check className="size-3.5" strokeWidth={3} />
      </span>
      <span
        className={
          strong
            ? "text-body-3 font-semibold break-keep text-slate-900"
            : "text-body-3 font-medium break-keep text-slate-700"
        }
      >
        {children}
      </span>
      {right ? <span className="ml-auto">{right}</span> : null}
    </label>
  );
}

export function BottomLinks({
  items,
  className,
}: {
  items: { label: string; href: string; strong?: boolean }[];
  /** 기본(mt-6 · text-body-3) 대신 쓸 여백 · 글자 크기. */
  className?: string;
}) {
  return (
    <div className={className ?? "mt-6 flex flex-wrap items-center justify-center gap-x-[14px] gap-y-1.5 text-body-3"}>
      {items.map((it, i) => (
        <React.Fragment key={it.href + it.label}>
          {i > 0 ? <span className="text-slate-300">·</span> : null}
          <Link
            href={it.href}
            className={
              it.strong
                ? "relative tap-44 font-semibold text-slate-900 no-underline"
                : "relative tap-44 font-medium text-slate-600 no-underline hover:text-slate-900"
            }
          >
            {it.label}
          </Link>
        </React.Fragment>
      ))}
    </div>
  );
}

export function Divider() {
  return <div className="my-[22px] h-px bg-slate-200" />;
}

/**
 * 휴대전화 입력 + 인증번호 발송/검증 블록.
 * 검증 성공 시 상위로 verificationId를 올려주고, 번호가 바뀌면 인증 상태를 초기화한다.
 */
export function PhoneVerificationField({
  purpose,
  phone,
  onPhoneChange,
  onVerified,
  idPrefix,
}: {
  purpose: PhoneVerificationPurpose;
  phone: string;
  onPhoneChange: (v: string) => void;
  onVerified: (verificationId: string | null) => void;
  idPrefix: string;
}) {
  const [code, setCode] = React.useState("");
  const [sent, setSent] = React.useState(false);
  const [left, setLeft] = React.useState(0);
  const [verified, setVerified] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!sent || left <= 0) return;
    const t = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [sent, left]);

  const mmss = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  async function handleSend() {
    setBusy(true);
    setError(null);
    const result = await sendPhoneCodeAction({ phone, purpose });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "인증번호를 보내지 못했어요. 다시 시도해 주세요.");
      return;
    }
    setSent(true);
    setLeft(180);
    setVerified(false);
    onVerified(null);
  }

  async function handleVerify() {
    setBusy(true);
    setError(null);
    const result = await verifyPhoneCodeAction({ phone, code, purpose });
    setBusy(false);
    if (!result.ok || !result.verificationId) {
      setError(result.error ?? "인증번호가 맞지 않아요.");
      return;
    }
    setVerified(true);
    onVerified(result.verificationId);
  }

  return (
    <>
      <div>
        <Label htmlFor={`${idPrefix}-phone`}>휴대전화번호</Label>
        <InputWithAction
          action={sent ? "재전송" : "인증"}
          onAction={handleSend}
          inputProps={{
            id: `${idPrefix}-phone`,
            type: "tel",
            inputMode: "tel",
            autoComplete: "tel",
            placeholder: "010-0000-0000",
            value: phone,
            disabled: busy || verified,
            onChange: (e) => {
              onPhoneChange(formatPhoneInput(e.target.value));
              setVerified(false);
              setSent(false);
              onVerified(null);
            },
          }}
        />
      </div>

      <div>
        <Label htmlFor={`${idPrefix}-code`}>인증번호</Label>
        <div className="relative">
          <Input
            id={`${idPrefix}-code`}
            inputMode="numeric"
            maxLength={6}
            placeholder="6자리 입력"
            value={code}
            disabled={!sent || verified}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="pr-[92px]"
          />
          <FieldActionButton
            onClick={handleVerify}
            disabled={!sent || verified || code.length !== 6 || busy}
            tone={verified ? "ok" : "default"}
          >
            {verified ? "완료" : "확인"}
          </FieldActionButton>
        </div>
        {verified ? <HelpText tone="ok">인증을 마쳤어요</HelpText> : null}
        {!verified && sent ? <HelpText>남은 시간 {mmss}</HelpText> : null}
        {error ? <HelpText tone="error">{error}</HelpText> : null}
      </div>
    </>
  );
}
