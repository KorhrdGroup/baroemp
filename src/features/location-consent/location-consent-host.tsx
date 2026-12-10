"use client";

import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LocationTermsBody } from "@/components/common/location-terms-body";
import { AppSheet } from "@/features/app-ui/app-sheet";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import { cn } from "@/lib/utils";
import {
  answerLocationConsent,
  LOCATION_CONSENT_OPEN_EVENT,
  locationConsentHostMode,
  markLocationConsent,
  setLocationConsentHost,
} from "./location-consent-ask";
import { grantLocationConsentAction } from "./location-consent-actions";

/*
  위치기반서비스 이용약관 동의 창(공용). (site)/layout 이 하나 둔다 — 웹은 가운데 모달, 앱은 앱 바텀시트.
  화면이 ensureLocationConsent() 를 부르면 뜬다(휴대폰 위치 허용 창보다 먼저).
  [동의하고 계속]: 회원은 서버(profiles.location_consent_at)에, 비회원은 이 기기(localStorage)에 둔 뒤 닫고 true.
  [취소] · 바깥 누름 · Escape: 아무것도 두지 않고 false — 부른 쪽은 위치를 묻지 않는다(동네를 직접 고르는 흐름).
  약관 전문은 같은 창 안에서 펼친다(앱에서 다른 화면으로 넘어가 보던 지도 · 목록을 잃지 않게).
*/

export const LOCATION_CONSENT_TITLE = "위치기반서비스 이용약관에 동의해 주세요";
const BODY_1 = "내 주변 공고와 지도의 '내 위치'를 보여 드리려면 휴대폰의 현재 위치를 써요.";
const BODY_2 = "위치는 이 기기에 하루만 두고 거리 계산에만 쓰며, 서버에 저장하지 않아요.";
const BODY_3 = "동의하지 않아도 동네를 직접 골라 공고를 볼 수 있어요. 설정에서 언제든 철회할 수 있어요.";
const SAVE_ERROR = "동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.";

type Variant = "web" | "app";

/** 펼친 약관 전문의 꼴(PolicyArticle 과 같은 선택자, 작은 글씨) */
export const LOCATION_TERMS_BOX =
  "space-y-4 rounded-xl bg-baro-field px-4 py-3 text-body-3 leading-relaxed break-keep text-slate-700 [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h2]:mb-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1";

function useAgree() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agree = async (onAgreed: () => void) => {
    if (pending) return;
    setError(null);
    if (locationConsentHostMode() !== "server") {
      // 비회원: 이 기기에만. 이용 기록(하루 한 번, 좌표 없음)을 남길 비회원 번호도 이때 만든다
      getOrCreateAnonymousId();
      markLocationConsent(new Date().toISOString());
      onAgreed();
      return;
    }
    setPending(true);
    let ok = false;
    try {
      const res = await grantLocationConsentAction({ source: "prompt" });
      ok = res.ok;
      if (res.ok) markLocationConsent(res.consentAt);
      else setError(res.error);
    } catch {
      setError(SAVE_ERROR);
    }
    setPending(false);
    if (ok) onAgreed();
  };
  return { pending, error, agree };
}

function TermsToggle({ open, onToggle, id }: { open: boolean; onToggle: () => void; id: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={id}
      onClick={onToggle}
      className="mt-3 h-11 text-body-2 font-semibold text-slate-600 underline underline-offset-4"
    >
      {open ? "약관 전문 접기" : "위치기반서비스 이용약관 전문 보기"}
    </button>
  );
}

function WebLocationConsentDialog({ onDone }: { onDone: (agreed: boolean) => void }) {
  const [open, setOpen] = useState(true);
  const [full, setFull] = useState(false);
  const decided = useRef(false);
  const finish = (agreed: boolean) => {
    if (decided.current) return;
    decided.current = true;
    setOpen(false);
    onDone(agreed);
  };
  const { pending, error, agree } = useAgree();
  const agreeButton = useRef<HTMLButtonElement>(null);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !pending && finish(false)}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] max-w-md gap-5 overflow-y-auto rounded-card px-5 pt-6 pb-4"
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          agreeButton.current?.focus();
        }}
      >
        <DialogHeader className="items-center gap-3 text-center sm:text-center">
          <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
            <MapPin className="size-6" aria-hidden />
          </span>
          <DialogTitle className="text-title-3 font-bold break-keep text-slate-900">{LOCATION_CONSENT_TITLE}</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2 text-left text-body-2 leading-relaxed font-medium break-keep text-slate-700">
              <p>{BODY_1}</p>
              <p>{BODY_2}</p>
              <p>{BODY_3}</p>
            </div>
          </DialogDescription>
        </DialogHeader>
        <div>
          <TermsToggle open={full} onToggle={() => setFull((v) => !v)} id="location-terms-full" />
          {full && (
            <div id="location-terms-full" className={cn(LOCATION_TERMS_BOX, "mt-1 max-h-72 overflow-y-auto")}>
              <LocationTermsBody />
            </div>
          )}
        </div>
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
            동의하지 않음
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AppLocationConsentSheet({ onDone }: { onDone: (agreed: boolean) => void }) {
  const agreed = useRef(false);
  const [full, setFull] = useState(false);
  const { pending, error, agree } = useAgree();

  return (
    <AppSheet
      label={LOCATION_CONSENT_TITLE}
      onClose={() => onDone(agreed.current)}
      locked={pending}
      className="max-h-[90dvh] overflow-y-auto px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      {(close) => (
        <>
          <h2 className="text-title-3 font-semibold break-keep text-slate-900">{LOCATION_CONSENT_TITLE}</h2>
          <div className="mt-2 space-y-2 text-body-2 break-keep text-slate-700">
            <p>{BODY_1}</p>
            <p>{BODY_2}</p>
            <p>{BODY_3}</p>
          </div>
          <TermsToggle open={full} onToggle={() => setFull((v) => !v)} id="location-terms-full" />
          {full && (
            <div id="location-terms-full" className={cn(LOCATION_TERMS_BOX, "mt-1")}>
              <LocationTermsBody />
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-body-2 font-medium text-baro-danger">
              {error}
            </p>
          )}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" onClick={close} disabled={pending} className="h-14 rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-800">
              동의 안 함
            </button>
            <button
              type="button"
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
 * (site)/layout 에 하나. 로그인 여부 · 서버 동의 값(getCurrentUser 가 같은 읽기로 가져온 location_consent_at)을 알리고,
 * ensureLocationConsent() 요청이 오면 창을 띄운다.
 */
export function LocationConsentHost({
  signedIn,
  consentAt,
  variant,
}: {
  signedIn: boolean;
  /** 문자열 = 동의, null = 미동의 · 철회, undefined = 칸을 못 읽음(이 기기 저장으로 대신) */
  consentAt: string | null | undefined;
  variant: Variant;
}) {
  const [asking, setAsking] = useState<number | null>(null);

  useEffect(() => {
    setLocationConsentHost({ signedIn, serverConsentAt: consentAt });
  }, [signedIn, consentAt]);

  // 화면에서 완전히 빠질 때만 정리한다. 동의 저장 뒤 레이아웃이 다시 그려져 consentAt 이 바뀔 때
  // 여기서 거부를 먼저 보내면, 시트가 닫힌 뒤 오는 동의(true)보다 앞서 "거부"로 처리된다(리뷰 12-10).
  useEffect(
    () => () => {
      setLocationConsentHost(null);
      answerLocationConsent(false);
    },
    [],
  );

  useEffect(() => {
    const onOpen = () => setAsking((n) => (n === null ? 1 : n));
    window.addEventListener(LOCATION_CONSENT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(LOCATION_CONSENT_OPEN_EVENT, onOpen);
  }, []);

  if (asking === null) return null;
  const onDone = (agreed: boolean) => {
    setAsking(null);
    answerLocationConsent(agreed);
  };
  return variant === "app" ? <AppLocationConsentSheet key={asking} onDone={onDone} /> : <WebLocationConsentDialog key={asking} onDone={onDone} />;
}
