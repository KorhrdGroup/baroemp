"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AI_OVERSEAS_TRANSFER_INTRO, AiOverseasTransferList } from "@/components/common/ai-overseas-transfer";
import { AppSheet } from "@/features/app-ui/app-sheet";
import { AI_CONSENT_POLICY_HREF, AI_CONSENT_RETRY_MESSAGE, runWithAiConsent, type AiConsentRequired } from "@/lib/ai/ai-consent";
import { cn } from "@/lib/utils";
import { grantAiConsentAction } from "./ai-consent-actions";

/*
  외부 AI 전송 동의 창(공용). AI 단추를 처음 누를 때 서버가 AI_CONSENT_REQUIRED 를 돌려주면 뜬다.
  웹은 가운데 모달, 앱은 앱 바텀시트(AppSheet). [동의하고 계속]을 누르면 서버에 동의를 저장한 뒤 창을 닫고,
  감싼 동작(useAiConsent().withAiConsent)이 원래 누른 AI 동작을 한 번 더 부른다. [취소]면 아무것도 보내지 않는다.

  문구 근거(12/10 확인, Anthropic Privacy Center): 상업용 API 의 입력 · 출력은 모델 학습에 쓰지 않는다(피드백 제출 시 예외 — 우리는 보내지 않음).
  보관 기간은 기본 30일 안 삭제지만 이용정책 위반 검토 시 더 길 수 있어, 창에는 적지 않고 개인정보처리방침 제25조에 맡긴다.
  "결과를 만드는 데만"은 Anthropic 의 안전 검토(오남용 감시) 보관까지 막는다는 뜻으로 읽힐 수 있어 "만"을 뺐다.
*/

export const AI_CONSENT_TITLE = "AI 기능을 쓰려면 동의가 필요해요";
const BODY_1 = "더 나은 결과를 위해 작성하신 이력서·자기소개서·진단 답변이 Anthropic(미국)의 AI 'Claude'로 전송돼요.";
const BODY_2 = "전송된 내용은 결과를 만드는 데 쓰이고, AI 학습에는 쓰이지 않아요.";
const BODY_3 = "동의하지 않아도 AI 없이 직접 작성하는 기능은 그대로 쓸 수 있어요.";

/** "자세히 보기"를 펼쳤을 때(앱) — 방침 제25조의 요점. */
const DETAILS: { label: string; text: string }[] = [
  { label: "받는 곳", text: "Anthropic, PBC (미국)" },
  { label: "보내는 내용", text: "AI 기능을 쓸 때의 이력서 · 자기소개서 · 직업진단 답변 내용" },
  { label: "보내는 때 · 방법", text: "AI 기능을 쓸 때마다 암호화해서 전송" },
  { label: "쓰는 곳", text: "AI 점검 · 문장 다듬기 · 초안 · 맞춤 질문 · 진단 요약 만들기" },
  { label: "보관", text: "Anthropic 정책에 따라 보관 후 삭제(개인정보처리방침 제25조)" },
  { label: "동의하지 않으면", text: "AI 기능만 쓸 수 없어요. 설정에서 언제든 철회할 수 있어요." },
];

type Variant = "web" | "app";

/** 동의 저장. 저장되면 onAgreed(창 닫기)를 부른다 — 누른 그 순간의 닫기 함수를 넘겨받는다. */
function useGrant() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agree = async (onAgreed: () => void) => {
    if (pending) return;
    setPending(true);
    setError(null);
    let ok = false;
    try {
      const res = await grantAiConsentAction();
      ok = res.ok;
      if (!res.ok) setError(res.error);
    } catch {
      setError("동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
    setPending(false);
    if (ok) onAgreed();
  };
  return { pending, error, agree };
}

function WebAiConsentDialog({ onDone }: { onDone: (agreed: boolean) => void }) {
  const [open, setOpen] = useState(true);
  const decided = useRef(false);
  const finish = (agreed: boolean) => {
    if (decided.current) return;
    decided.current = true;
    setOpen(false);
    onDone(agreed);
  };
  const { pending, error, agree } = useGrant();
  const agreeButton = useRef<HTMLButtonElement>(null);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !pending && finish(false)}>
      <DialogContent
        className="max-w-md gap-6 rounded-card px-5 pt-6 pb-4"
        showCloseButton={false}
        // 열리면 첫 링크("자세히 보기")가 아니라 [동의하고 계속]에 포커스 — Enter 로 바로 고를 수 있게(취소는 Escape)
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          agreeButton.current?.focus();
        }}
      >
        <DialogHeader className="items-center gap-3 text-center sm:text-center">
          <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
            <Sparkles className="size-6" aria-hidden />
          </span>
          <DialogTitle className="text-title-3 font-bold break-keep text-slate-900">{AI_CONSENT_TITLE}</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2 text-left text-body-2 leading-relaxed font-medium break-keep text-slate-700">
              <p>{BODY_1}</p>
              <p>{BODY_2}</p>
              <p>{BODY_3}</p>
              <p className="text-body-3 text-slate-600">
                <a href={AI_CONSENT_POLICY_HREF} target="_blank" rel="noopener" className="underline underline-offset-2">
                  자세히 보기
                </a>{" "}
                · 마이페이지 내 정보에서 언제든 철회할 수 있어요
              </p>
            </div>
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-center text-body-2 font-medium text-baro-danger">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-1">
          <Button
            ref={agreeButton}
            size="lg"
            className="w-full rounded-xl bg-baro-blue text-body-2 font-semibold text-white hover:bg-baro-blue"
            onClick={() => agree(() => finish(true))}
            disabled={pending}
          >
            {pending ? "저장 중..." : "동의하고 계속"}
          </Button>
          <Button
            variant="ghost"
            className="h-10 w-full text-body-3 font-medium text-slate-600 hover:bg-transparent hover:text-slate-600"
            onClick={() => finish(false)}
            disabled={pending}
          >
            취소
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AppAiConsentSheet({ onDone }: { onDone: (agreed: boolean) => void }) {
  const agreed = useRef(false);
  const [more, setMore] = useState(false);
  // 방침 제25조 제4항 전문(시트 안에서 펼친다)
  const [full, setFull] = useState(false);
  const { pending, error, agree } = useGrant();

  return (
    // 닫힘 움직임이 끝난 뒤 onClose — 그때 동의했는지를 알린다(바깥 누름 · Escape 는 취소).
    <AppSheet
      label={AI_CONSENT_TITLE}
      onClose={() => onDone(agreed.current)}
      locked={pending}
      className="max-h-[90dvh] overflow-y-auto px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold break-keep text-slate-900">{AI_CONSENT_TITLE}</h2>
          <div className="mt-2 space-y-2 text-body-2 break-keep text-slate-700">
            <p>{BODY_1}</p>
            <p>{BODY_2}</p>
            <p>{BODY_3}</p>
          </div>
          {/* 앱은 방침 페이지로 넘어가면 쓰던 화면(저장 전 이력서 · 진단 답)을 떠나므로, 요점과 전문 모두 이 시트 안에서 펼친다.
              (프로젝트의 바깥 열기 openExternalUrl 은 앱에서 지금 창을 옮기는 방식이라 같은 도메인인 /privacy 는 앱 안 이동이 된다) */}
          <button
            type="button"
            aria-expanded={more}
            aria-controls="ai-consent-more"
            onClick={() => setMore(!more)}
            className="mt-3 h-11 text-body-2 font-semibold text-slate-600 underline underline-offset-4"
          >
            {more ? "자세히 접기" : "자세히 보기"}
          </button>
          {more && (
            <div id="ai-consent-more" className="mt-1 rounded-xl bg-baro-field px-4 py-3 text-body-3 break-keep text-slate-700">
              <dl className="space-y-2">
                {DETAILS.map((d) => (
                  <div key={d.label}>
                    <dt className="font-semibold text-slate-900">{d.label}</dt>
                    <dd>{d.text}</dd>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                aria-expanded={full}
                aria-controls="ai-consent-full"
                onClick={() => setFull(!full)}
                className="mt-1 h-11 font-semibold text-baro-blue-600 underline underline-offset-4"
              >
                {full ? "조항 전문 접기" : "개인정보처리방침 제25조 제4항 전문 보기"}
              </button>
              {full && (
                <section id="ai-consent-full" aria-label="개인정보처리방침 제25조 제4항" className="mt-1 border-t border-slate-200 pt-3">
                  <h3 className="font-semibold text-slate-900">개인정보처리방침 제25조(국외 이전 개인정보의 보호) 제4항</h3>
                  <p className="mt-1">{AI_OVERSEAS_TRANSFER_INTRO}</p>
                  <AiOverseasTransferList className="mt-2 list-disc space-y-1 pl-5" />
                </section>
              )}
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-body-2 font-medium text-baro-danger">
              {error}
            </p>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={close} disabled={pending} className="h-14 rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-800">
              취소
            </button>
            <button
              type="button"
              // 누른 때의 close(잠기기 전)로 닫는다 — 저장 중에는 시트가 잠겨 있다.
              onClick={() =>
                agree(() => {
                  agreed.current = true;
                  close();
                })
              }
              disabled={pending}
              aria-busy={pending}
              className={cn("h-14 rounded-xl bg-baro-blue text-body-1 font-semibold text-white", pending && "opacity-60")}
            >
              {pending ? "저장 중…" : "동의하고 계속"}
            </button>
          </div>
        </>
      )}
    </AppSheet>
  );
}

/**
 * AI 액션을 동의 확인과 함께 부르는 훅.
 *   const ai = useAiConsent("web");
 *   const result = await ai.withAiConsent(() => reviewResumeAiAction(id)); // 취소면 null
 *   ...
 *   {ai.dialog}
 * ask(): 동의 창만 띄우고 동의(저장까지 끝남)했는지 돌려준다(직업진단처럼 취소해도 다른 길로 이어 갈 때).
 */
export function useAiConsent(variant: Variant) {
  // 떠 있는 창의 번호(창마다 새로 그리게). 답을 기다리는 쪽은 resolver 에 둔다.
  const [asking, setAsking] = useState<number | null>(null);
  const resolver = useRef<((agreed: boolean) => void) | null>(null);

  const ask = () =>
    new Promise<boolean>((resolve) => {
      // 이미 떠 있는 창이 있으면(두 번 누름) 앞의 요청은 취소로 끝낸다.
      resolver.current?.(false);
      resolver.current = resolve;
      setAsking((n) => (n ?? 0) + 1);
    });

  // 동의했는데도 서버가 또 동의 필요면(저장 직후 지연 등) 조용히 멈추지 않고 잠시 안내를 띄운다(부른 쪽은 null 을 받아 멈춘다).
  const [retryNotice, setRetryNotice] = useState(0);
  useEffect(() => {
    if (!retryNotice) return;
    const t = setTimeout(() => setRetryNotice(0), 4000);
    return () => clearTimeout(t);
  }, [retryNotice]);

  const withAiConsent = <T,>(call: () => Promise<T | AiConsentRequired>) =>
    runWithAiConsent(call, ask, () => setRetryNotice((n) => n + 1));

  const onDone = (agreed: boolean) => {
    const resolve = resolver.current;
    resolver.current = null;
    setAsking(null);
    resolve?.(agreed);
  };

  const sheet =
    asking === null ? null : variant === "app" ? (
      <AppAiConsentSheet key={asking} onDone={onDone} />
    ) : (
      <WebAiConsentDialog key={asking} onDone={onDone} />
    );
  // 안내는 body 바로 아래에(앱 아래 탭 · 움직이는 부모에 가리지 않게). 누른 뒤에만 생기므로 서버 그리기와 어긋나지 않는다.
  const notice = retryNotice
    ? createPortal(
        <p
          role="alert"
          className={cn(
            "fixed inset-x-4 z-[70] mx-auto max-w-md rounded-xl bg-slate-900 px-4 py-3 text-center text-body-2 font-medium break-keep text-white shadow-lg",
            variant === "app" ? "bottom-[calc(5.5rem+env(safe-area-inset-bottom))]" : "bottom-6",
          )}
        >
          {AI_CONSENT_RETRY_MESSAGE}
        </p>,
        document.body,
      )
    : null;
  const dialog = (
    <>
      {sheet}
      {notice}
    </>
  );

  return { withAiConsent, ask, dialog };
}
