"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { ensureLocationConsent, hasLocationConsentNow, markLocationConsent, subscribeLocationConsent } from "./location-consent-ask";
import { revokeLocationConsentAction } from "./location-consent-actions";

/*
  "위치기반서비스 이용 동의" 켜고 끄기(앱 설정 위치 칸 · 웹 내 정보). 켜면 동의 창(약관 요약 · 전문)을 거쳐 저장하고,
  끄면 철회한다 — 서버 동의 시각을 비우고(회원), 이 기기 저장 · 위치 쿠키(baro_app_here) · 이용 기록을 지운다.
  상태는 레이아웃의 동의 호스트(location-consent-ask.ts)를 따라간다(다른 화면에서 동의한 것도 바로 보인다).
*/

function useLocationConsentSwitch(initialOn: boolean) {
  const on = useSyncExternalStore(subscribeLocationConsent, hasLocationConsentNow, () => initialOn);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = () => {
    setError(null);
    start(async () => {
      if (!on) {
        await ensureLocationConsent();
        return;
      }
      try {
        const res = await revokeLocationConsentAction();
        if (res.ok) markLocationConsent(null);
        else setError(res.error);
      } catch {
        setError("철회하지 못했어요. 잠시 후 다시 시도해 주세요.");
      }
    });
  };
  return { on, error, pending, toggle };
}

const LINK = "/location-terms";

function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={cn("relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-baro-blue" : "bg-slate-300")}>
      <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform", on ? "translate-x-5.5" : "translate-x-0.5")} />
    </span>
  );
}

/** 앱 설정 "위치" 칸 안의 한 줄(li) */
export function AppLocationConsentRow({ initialOn }: { initialOn: boolean }) {
  const { on, error, pending, toggle } = useLocationConsentSwitch(initialOn);
  return (
    <li>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-busy={pending}
        disabled={pending}
        onClick={toggle}
        className="@container flex w-full items-center gap-4 px-5 py-4 text-left"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700 @max-[19em]:hidden">
          <MapPin className="size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body-1 font-semibold text-slate-900">위치기반서비스 이용 동의</span>
          <span className="mt-0.5 block text-body-2 break-keep text-slate-600">
            {on ? "내 주변 공고 · 지도의 내 위치에 써요. 끄면 동의가 철회돼요" : "켜면 위치기반서비스 이용약관 동의를 받아요"}
          </span>
        </span>
        <Switch on={on} />
      </button>
      <p className="-mt-2 px-5 pb-3 text-body-3 break-keep text-slate-600">
        <a href={LINK} className="inline-flex min-h-11 items-center underline underline-offset-2">
          위치기반서비스 이용약관 보기
        </a>
      </p>
      {error && (
        <p role="alert" className="px-5 pb-3 text-body-2 font-medium text-baro-danger">
          {error}
        </p>
      )}
    </li>
  );
}

/** 웹 내 정보(/mypage/account) 카드 한 장 */
export function LocationConsentSettingCard({ initialOn }: { initialOn: boolean }) {
  const { on, error, pending, toggle } = useLocationConsentSwitch(initialOn);
  return (
    <div className="rounded-card bg-white p-6 sm:px-8">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p id="account-location" className="text-body-1 font-semibold text-slate-900">
            위치기반서비스 이용 동의
          </p>
          <p className="mt-0.5 text-body-2 font-medium break-keep text-slate-600">
            {on
              ? "일자리 지도의 '내 위치'에 휴대폰 · 브라우저의 현재 위치를 써요. 끄면 동의가 철회돼요."
              : "동의하지 않았어요. 일자리 지도에서 '내 위치'를 처음 누를 때 물어봐요."}{" "}
            <a href={LINK} target="_blank" rel="noopener" className="underline underline-offset-2">
              약관 보기
            </a>
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="account-location"
          aria-busy={pending}
          disabled={pending}
          onClick={toggle}
          className="shrink-0 disabled:opacity-60"
        >
          <Switch on={on} />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-body-2 font-medium text-baro-danger">
          {error}
        </p>
      )}
    </div>
  );
}
