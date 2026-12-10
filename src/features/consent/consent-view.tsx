"use client";

import { type ReactNode, useState, useTransition } from "react";
import { Check, ChevronDown, ClipboardCheck } from "lucide-react";
import { AiOverseasTransferDetails } from "@/components/common/ai-overseas-transfer";
import { signOutAction } from "@/features/auth/auth-actions";
import {
  allConsentsChecked,
  NO_CHOICES,
  requiredConsentError,
  requiredConsentsChecked,
  setAllConsents,
  type ConsentChoices,
  type OptionalShown,
} from "@/lib/consent/consent-gate";
import { cn } from "@/lib/utils";
import { agreeConsentsAction } from "./consent-actions";

/*
  필수 동의 화면(/consent). 소셜 가입 직후 · 이용약관 동의 기록이 없는 로그인 회원이 사이트를 열면 먼저 온다((site)/layout · ConsentGate).
  [전체 동의] / [필수] 이용약관 / [필수] 개인정보 수집·이용 / [선택] 마케팅·알림톡 / [선택] AI 국외 이전 / [선택] 위치기반서비스.
  이미 동의한 선택 항목은 page.tsx 가 빼서 넘긴다(shown). 필수 둘을 체크해야 [동의하고 시작하기].
  각 항목의 "보기"는 같은 화면 안에서 펼친다(앱에서 다른 화면으로 넘어가지 않게). [동의하지 않고 나가기] = 로그아웃.
  앱은 앱 모양(큰 체크 · 큰 단추 · 아래 고정 단추 + 안전 영역), 웹은 웹 모양(가입 화면과 같은 판).
*/

type Variant = "web" | "app";

export interface ConsentDocs {
  terms: ReactNode;
  privacy: ReactNode;
  marketing: ReactNode;
  location: ReactNode;
}

type ItemKey = keyof ConsentChoices;

const LABEL: Record<ItemKey, string> = {
  terms: "[필수] 이용약관 동의",
  privacy: "[필수] 개인정보 수집·이용 동의",
  marketing: "[선택] 마케팅 정보·알림톡 수신 동의",
  ai: "[선택] AI 기능 이용을 위한 개인정보 국외 이전 동의 (Anthropic, 미국)",
  location: "[선택] 위치기반서비스 이용약관 동의",
};

const HINT: Partial<Record<ItemKey, string>> = {
  marketing: "받을 수 있는 지원금·교육 안내와 서비스 소식을 카카오 알림톡으로 보내드려요. 언제든 끌 수 있어요.",
  ai: "이력서 점검 · 자기소개서 · AI 직업진단에 써요. 동의하지 않아도 다른 기능은 그대로 쓸 수 있고, 처음 쓸 때 다시 물어요.",
  location: "내 주변 공고 · 지도의 내 위치에 써요. 동의하지 않아도 동네를 직접 골라 볼 수 있고, 처음 쓸 때 다시 물어요.",
};

/** 펼친 문서의 꼴(PolicyArticle 과 같은 선택자, 작은 글씨) */
const DOC_BOX =
  "space-y-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-body-3 leading-relaxed font-medium break-keep text-slate-700 [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h2]:mb-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1";

function Box({ checked, big }: { checked: boolean; big: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex flex-none items-center justify-center rounded-md leading-none",
        big ? "size-7" : "size-[22px]",
        checked ? "bg-baro-blue text-white" : "border-[1.5px] border-slate-300 text-transparent",
      )}
    >
      <Check className={big ? "size-4.5" : "size-3.5"} strokeWidth={3} />
    </span>
  );
}

function Row({
  id,
  label,
  hint,
  checked,
  onChange,
  doc,
  big,
  strong,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  doc?: ReactNode;
  big: boolean;
  strong?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const docId = `consent-doc-${id}`;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start gap-2">
        <label className={cn("flex min-w-0 flex-1 cursor-pointer items-start gap-2.5", big ? "min-h-11 py-1.5" : "py-0.5")}>
          <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
          <Box checked={checked} big={big} />
          <span
            className={cn(
              "min-w-0 break-keep",
              big ? "text-body-1" : "text-body-3",
              strong ? "font-semibold text-slate-900" : "font-medium text-slate-800",
            )}
          >
            {label}
          </span>
        </label>
        {doc && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={docId}
            onClick={() => setOpen((v) => !v)}
            className={cn(
              "relative flex shrink-0 items-center gap-0.5 font-medium whitespace-nowrap text-slate-600 underline underline-offset-2",
              big ? "min-h-11 text-body-2" : "tap-44 text-body-3",
            )}
          >
            {open ? "접기" : "보기"}
            <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>
      {hint && (
        <p className={cn("leading-relaxed font-medium break-keep text-slate-600", big ? "pl-9.5 text-body-2" : "pl-8 text-body-3")}>
          {hint}
        </p>
      )}
      {doc && (
        <div id={docId} hidden={!open} className={cn(DOC_BOX, big ? "ml-9.5" : "ml-8", "max-h-80 overflow-y-auto")}>
          {doc}
        </div>
      )}
    </div>
  );
}

export function ConsentView({ next, variant, shown, docs }: { next: string; variant: Variant; shown: OptionalShown; docs: ConsentDocs }) {
  const app = variant === "app";
  const [choices, setChoices] = useState<ConsentChoices>(NO_CHOICES);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = requiredConsentsChecked(choices);
  const set = (key: ItemKey) => (v: boolean) => setChoices((c) => ({ ...c, [key]: v }));

  const submit = () => {
    const missing = requiredConsentError(choices);
    if (missing) {
      setError(missing);
      return;
    }
    setError(null);
    start(async () => {
      try {
        // 성공하면 서버가 next 로 보낸다(돌아오지 않음). 돌아오면 실패.
        const res = await agreeConsentsAction({ choices, next });
        if (res && !res.ok) setError(res.error);
      } catch (e) {
        // 화면 이동(redirect)은 프레임워크가 처리한다. 그 밖의 오류만 알린다
        const digest = e && typeof e === "object" && "digest" in e ? String((e as { digest?: unknown }).digest) : "";
        if (!digest.startsWith("NEXT_REDIRECT")) setError("동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
      }
    });
  };

  const items = (
    <div className={cn("flex flex-col rounded-xl", app ? "gap-3 bg-white px-4 py-4" : "gap-[11px] bg-gov-surface px-[18px] py-4")}>
      <label className={cn("flex cursor-pointer items-center gap-2.5", app && "min-h-12")}>
        <input
          type="checkbox"
          checked={allConsentsChecked(shown, choices)}
          onChange={(e) => setChoices(setAllConsents(shown, e.target.checked))}
          className="peer sr-only"
        />
        <Box checked={allConsentsChecked(shown, choices)} big={app} />
        <span className={cn("font-bold break-keep text-slate-900", app ? "text-title-3" : "text-body-2")}>전체 동의</span>
      </label>
      <p className={cn("-mt-1 leading-relaxed font-medium break-keep text-slate-600", app ? "pl-9.5 text-body-2" : "pl-8 text-body-3")}>
        필수와 선택 항목에 모두 동의해요. 선택 항목은 동의하지 않아도 서비스를 쓸 수 있어요.
      </p>
      <div className="h-px bg-slate-200" />
      <Row id="terms" label={LABEL.terms} checked={choices.terms} onChange={set("terms")} doc={docs.terms} big={app} strong />
      <Row id="privacy" label={LABEL.privacy} checked={choices.privacy} onChange={set("privacy")} doc={docs.privacy} big={app} strong />
      {shown.marketing && (
        <Row
          id="marketing"
          label={LABEL.marketing}
          hint={HINT.marketing}
          checked={choices.marketing}
          onChange={set("marketing")}
          doc={docs.marketing}
          big={app}
        />
      )}
      {shown.ai && (
        <Row
          id="ai"
          label={LABEL.ai}
          hint={HINT.ai}
          checked={choices.ai}
          onChange={set("ai")}
          doc={<AiOverseasTransferDetails id="consent-ai-transfer" />}
          big={app}
        />
      )}
      {shown.location && (
        <Row
          id="location"
          label={LABEL.location}
          hint={HINT.location}
          checked={choices.location}
          onChange={set("location")}
          doc={docs.location}
          big={app}
        />
      )}
    </div>
  );

  const errorLine = error ? (
    <p role="alert" className={cn("font-medium break-keep text-baro-danger", app ? "text-body-1" : "text-body-2")}>
      {error}
    </p>
  ) : null;

  const leave = (
    <form action={signOutAction}>
      <button
        type="submit"
        disabled={pending}
        className={cn(
          "w-full font-semibold text-slate-600 underline-offset-4 hover:underline",
          app ? "min-h-12 text-body-1" : "h-11 text-body-3",
        )}
      >
        동의하지 않고 나가기
      </button>
    </form>
  );

  if (app) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-xl flex-col bg-baro-field">
        <div className="flex-1 space-y-4 px-5 pt-6 pb-6">
          <div className="px-1">
            <h1 className="text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">약관에 동의해 주세요</h1>
            <p className="mt-2 text-body-1 break-keep text-slate-700">
              한평생 바로취업을 쓰려면 이용약관과 개인정보 수집·이용에 동의가 필요해요.
            </p>
          </div>
          {items}
          {errorLine}
        </div>
        {/* 아래 고정 단추(아래 탭은 이 화면에서 감춘다). 홈 막대 자리(안전 영역)만큼 띄운다 */}
        <div className="sticky bottom-0 border-t border-slate-100 bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={submit}
            disabled={pending}
            aria-busy={pending}
            aria-disabled={!ready}
            className={cn(
              "min-h-14 w-full rounded-xl px-4 text-body-1 font-semibold text-white",
              ready ? "bg-baro-blue" : "bg-baro-blue/50",
              pending && "opacity-60",
            )}
          >
            {pending ? "저장 중…" : "동의하고 시작하기"}
          </button>
          <div className="mt-1">{leave}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="draft3-theme page-gray flex-1 bg-baro-page">
      <div className="mx-auto max-w-lg px-4.5 pt-10 pb-20">
        <div className="rounded-card bg-white px-5 py-7 sm:px-8">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <ClipboardCheck className="size-6" aria-hidden />
            </span>
            <h1 className="text-title-2 font-bold break-keep text-slate-900">약관에 동의해 주세요</h1>
            <p className="text-body-2 leading-relaxed font-medium break-keep text-slate-600">
              한평생 바로취업을 쓰려면 이용약관과 개인정보 수집·이용에 동의가 필요해요.
            </p>
          </div>
          <div className="mt-6">{items}</div>
          {errorLine && <div className="mt-3">{errorLine}</div>}
          <button
            type="button"
            onClick={submit}
            disabled={pending}
            aria-busy={pending}
            aria-disabled={!ready}
            className={cn(
              "mt-5 h-12 w-full rounded-xl text-body-2 font-semibold text-white",
              ready ? "bg-baro-blue" : "bg-baro-blue/50",
              pending && "opacity-60",
            )}
          >
            {pending ? "저장 중..." : "동의하고 시작하기"}
          </button>
          <div className="mt-1">{leave}</div>
        </div>
      </div>
    </div>
  );
}
