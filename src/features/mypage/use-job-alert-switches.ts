"use client";

import { useOptimistic, useState, useTransition } from "react";
import { saveJobAlertSettingsAction } from "./job-alert-actions";
import { setMarketingConsentAction } from "@/features/profile/marketing-consent-actions";
import type { JobAlertSettings } from "@/services/job-alert.service";

/**
 * 마이 "알림" 스위치의 저장 규칙. 웹 마이(JobAlertPanel)와 앱 마이(app-ui/app-my-parts.tsx)가 같은 규칙을 쓰도록 여기 한 곳에 둔다.
 * - 카카오톡 공고 알림: 켤 때 희망 조건 지역(또는 저장된 지역)이 있으면 바로 켜고, 없으면 조건 고르는 판(open)을 연다.
 * - 교육 과정 · 이벤트 소식: 광고성 정보 수신 동의(setMarketingConsentAction) — 내 정보 화면의 스위치와 같은 값.
 * - 모두 받기: 둘 다 켠다(지역이 없으면 소식 동의만 저장하고 판을 연다). 둘 다 켜져 있으면 둘 다 끈다.
 * - 스위치는 저장을 기다리지 않고 먼저 움직인다(실패하면 서버 값으로 돌아온다).
 */
export function useJobAlertSwitches({
  settings,
  marketingConsent,
  suggestedRegion,
}: {
  settings: JobAlertSettings;
  marketingConsent: boolean;
  suggestedRegion?: string;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /*
    저장 중인 동안 스위치에 먼저 보일 값. useOptimistic 은 저장(transition)이 끝나 새 서버 값이 화면에 들어올 때까지 이 값을 쥐고 있다.
    저장이 끝나자마자 지우면 새 값이 오기 전 잠깐 옛 값으로 돌아가 스위치가 켜짐 → 꺼짐 → 켜짐으로 깜빡였다.
  */
  const [optimistic, setOptimistic] = useOptimistic<{ job?: boolean; marketing?: boolean }, { job?: boolean; marketing?: boolean }>(
    {},
    (current, next) => ({ ...current, ...next }),
  );
  const [pending, startSave] = useTransition();
  const quickRegion = settings.region ?? suggestedRegion;
  const jobOn = optimistic.job ?? settings.enabled;
  const marketingOn = optimistic.marketing ?? marketingConsent;
  const allOn = jobOn && marketingOn;

  function run(next: { job?: boolean; marketing?: boolean }, task: () => Promise<string | null>) {
    setError(null);
    startSave(async () => {
      setOptimistic(next);
      try {
        const message = await task();
        if (message) setError(message);
      } catch {
        setError("저장하지 못했어요. 잠시 후 다시 시도해주세요.");
      }
    });
  }

  async function saveJob(enabled: boolean): Promise<string | null> {
    const result = await saveJobAlertSettingsAction({
      enabled,
      region: enabled ? quickRegion : settings.region,
      regionSigungu: settings.regionSigungu,
      jobCategories: settings.jobCategories,
    });
    return result.ok ? null : result.error;
  }

  async function saveMarketing(consent: boolean): Promise<null> {
    await setMarketingConsentAction({ consent });
    return null;
  }

  function toggleJob() {
    if (jobOn) run({ job: false }, () => saveJob(false));
    else if (quickRegion) run({ job: true }, () => saveJob(true));
    else setOpen(true);
  }

  function toggleAll() {
    if (allOn) {
      run({ job: false, marketing: false }, async () => {
        await saveMarketing(false);
        return saveJob(false);
      });
      return;
    }
    const jobNow = jobOn || Boolean(quickRegion);
    run({ job: jobNow, marketing: true }, async () => {
      if (!marketingOn) await saveMarketing(true);
      if (jobOn) return null;
      if (quickRegion) return saveJob(true);
      setOpen(true);
      return null;
    });
  }

  function toggleMarketing() {
    run({ marketing: !marketingOn }, () => saveMarketing(!marketingOn));
  }

  return { open, setOpen, error, pending, quickRegion, jobOn, marketingOn, allOn, toggleJob, toggleAll, toggleMarketing };
}
