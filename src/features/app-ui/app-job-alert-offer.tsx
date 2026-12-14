"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, Check, X } from "lucide-react";
import { saveJobAlertSettingsAction } from "@/features/mypage/job-alert-actions";
import type { JobAlertOffer } from "@/services/job-alert.service";
import { AppSheet } from "./app-sheet";

/*
  지원한 뒤 "카카오톡 공고 알림도 받으시겠어요?"(12-14 요청). 켜면 매일 아침 10시 크론(send-job-alerts)이
  고른 지역의 새 공고를 카카오톡 알림톡으로 하루 한 건 보낸다 — 마이 "알림" 스위치와 같은 저장(saveJobAlertSettingsAction).
  - 서버가 권할 값(getJobAlertOffer)을 줄 때만: 이미 켰거나 · 휴대폰 번호가 없으면 null 이라 묻지 않는다.
  - "다음에 할게요" · 닫기 · 켜기 모두 이 기기에 시각을 적어 7일 동안 다시 묻지 않는다(지원할 때마다 묻지 않게).
*/
const ASKED_KEY = "baro:job-alert-offer-at";
const ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

/** 지금 물어도 되는지(최근 7일 안에 물었으면 false). 저장소를 못 쓰면 묻는다 */
export function canAskJobAlert(offer: JobAlertOffer | null | undefined): offer is JobAlertOffer {
  if (!offer) return false;
  try {
    const at = Number(localStorage.getItem(ASKED_KEY));
    return !(at > 0 && Date.now() - at < ASK_AGAIN_MS);
  } catch {
    return true;
  }
}

export function markJobAlertAsked() {
  try {
    localStorage.setItem(ASKED_KEY, String(Date.now()));
  } catch {
    /* 저장소 못 씀 — 다음에 또 물을 뿐 */
  }
}

/** 묻는 칸(지원 완료 시트 · 지원 기록 시트 안에 둔다) */
export function AppJobAlertOfferBlock({
  offer,
  onFinish,
  onBusy,
}: {
  offer: JobAlertOffer;
  onFinish: () => void;
  /** 저장하는 동안 시트를 못 닫게(닫으면 실패해도 모른다, Opus 리뷰) */
  onBusy?: (busy: boolean) => void;
}) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<"ask" | "on" | "error">("ask");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => onBusy?.(pending), [pending, onBusy]);

  const turnOn = () => {
    if (pending) return;
    start(async () => {
      try {
        const result = await saveJobAlertSettingsAction({
          enabled: true,
          region: offer.region,
          regionSigungu: offer.regionSigungu,
          jobCategories: offer.jobCategories,
        });
        if (result.ok) {
          markJobAlertAsked();
          setState("on");
        }
        else {
          setError(result.error);
          setState("error");
        }
      } catch {
        setError("저장하지 못했어요. 잠시 후 다시 시도해주세요.");
        setState("error");
      }
    });
  };

  const later = () => {
    markJobAlertAsked();
    onFinish();
  };

  if (state === "on") {
    return (
      <div role="status" className="rounded-2xl bg-baro-blue-50 p-4 text-left">
        <p className="flex items-center gap-2 text-body-1 font-semibold text-baro-blue-600">
          <Check className="size-5" aria-hidden />
          카카오톡 공고 알림을 켰어요
        </p>
        <p className="mt-1 text-body-3 break-keep text-slate-700">
          내일부터 매일 아침 10시에 {offer.regionLabel} 새 공고를 보내 드려요. 마이 › 알림에서 언제든 끌 수 있어요.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 text-left">
      <p className="flex items-center gap-2 text-body-1 font-semibold break-keep text-slate-900">
        <BellRing className="size-5 shrink-0 text-baro-blue" aria-hidden />
        카카오톡 공고 알림도 설정하시겠어요?
      </p>
      <p className="mt-1 text-body-3 break-keep text-slate-600">
        매일 아침 10시, {offer.regionLabel}에 새로 올라온 공고를 카카오톡으로 하루 한 번 알려 드려요.
      </p>
      {state === "error" && error && (
        <p role="alert" className="mt-2 text-body-3 font-medium text-red-600">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={later}
          disabled={pending}
          className="flex h-12 flex-1 items-center justify-center rounded-xl bg-slate-100 text-body-2 font-semibold text-slate-700"
        >
          다음에 할게요
        </button>
        <button
          type="button"
          onClick={turnOn}
          disabled={pending}
          className="flex h-12 flex-[1.4] items-center justify-center rounded-xl bg-baro-blue text-body-2 font-semibold text-white disabled:opacity-60"
        >
          {pending ? "켜는 중…" : "알림 받기"}
        </button>
      </div>
    </div>
  );
}

/**
 * 원본 공고(고용24 등)에 "지원 기록"을 남긴 뒤 띄우는 시트. 쌓인 포인트도 시트 안에 적는다(따로 알림을 띄우면 시트와 겹친다 — 바로 지원 시트와 같은 방식).
 */
export function AppApplyRecordedSheet({ offer, points, onClose }: { offer: JobAlertOffer; points: number; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <AppSheet
      label="지원 기록"
      locked={busy}
      onClose={() => {
        markJobAlertAsked();
        onClose();
      }}
      className="px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      {(close) => (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-title-3 font-bold text-slate-900">지원 기록을 남겼어요</h2>
              <p className="mt-1 text-body-3 break-keep text-slate-600">마이 › 지원한 공고에서 진행 상황을 바꿀 수 있어요.</p>
            </div>
            <button type="button" aria-label="닫기" onClick={close} className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center text-slate-700">
              <X className="size-6" aria-hidden />
            </button>
          </div>
          {points > 0 && <PointsLine points={points} />}
          <div className="mt-4">
            <AppJobAlertOfferBlock offer={offer} onFinish={close} onBusy={setBusy} />
          </div>
        </>
      )}
    </AppSheet>
  );
}

export function PointsLine({ points }: { points: number }) {
  return (
    <p className="mt-4 flex items-center gap-2 rounded-xl bg-baro-blue-50 px-4 py-3 text-body-2 font-semibold text-baro-blue-600">
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-baro-blue text-label-1 font-bold text-white">
        P
      </span>
      교육포인트 {points.toLocaleString("ko-KR")}P가 쌓였어요
    </p>
  );
}
