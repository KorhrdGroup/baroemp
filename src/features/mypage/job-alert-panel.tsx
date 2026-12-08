"use client";

import { useOptimistic, useState, useTransition } from "react";
import { BellRing, Megaphone, MessageCircle, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { REGION_LABELS } from "@/lib/labels";
import { jobCategoryLabel } from "@/lib/jobs/job-category-groups";
import { JobAlertSettingsForm, jobAlertSummary } from "./job-alert-settings-form";
import { saveJobAlertSettingsAction } from "./job-alert-actions";
import { setMarketingConsentAction } from "@/features/profile/marketing-consent-actions";
import type { JobAlertSettings } from "@/services/job-alert.service";

/**
 * 마이페이지 "알림" 카드. 세 줄 모두 스위치 - 누르면 바로 저장한다.
 * 공고 알림은 앱 푸시("휴대폰 알림", AppPushSetting)와 헷갈리지 않게 이름에 카카오톡을 붙이고 말풍선 아이콘을 쓴다.
 * 맨 위 "알림 모두 받기"로 두 칸(카카오톡 공고 알림 · 교육 과정 · 이벤트 소식(광고))을 한 번에 켜도록 이끈다.
 * - 공고 알림을 켤 때 희망 조건 지역(또는 저장된 지역)이 있으면 바로 켜고, 없으면 조건 고르는 팝업(JobAlertSettingsForm)을 연다.
 *   "모두 받기"도 같다 - 지역이 없으면 소식 동의만 저장하고 팝업을 연다.
 * - 스위치는 저장을 기다리지 않고 먼저 움직인다(실패하면 서버 값으로 돌아온다).
 */
export function JobAlertPanel({
  settings,
  marketingConsent,
  suggestedRegion,
  recentJobCount = 0,
  inApp = false,
}: {
  settings: JobAlertSettings;
  /** 교육 과정 · 이벤트(마케팅) 소식 수신 동의. 내 정보 화면의 스위치와 같은 값. */
  marketingConsent: boolean;
  /** 희망 조건의 지역 코드. 지역을 묻지 않고 바로 켜는 데 쓴다. */
  suggestedRegion?: string;
  /** 이 조건으로 최근 일주일 올라온 새 공고 수(countRecentJobsForAlert). "모두 받기" 줄에서 켤 마음이 들게 보여준다. */
  recentJobCount?: number;
  /** 앱이면 할인 문구 대신 혜택 소식이라고 쓴다(앱에서는 과정 결제를 안내하지 않는다). */
  inApp?: boolean;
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
  /* "충남 요양보호사" - 숫자를 센 조건 그대로. 직종을 여럿 골랐으면 길어지니 지역만. */
  const countLabel = [
    quickRegion === "all" ? "전국" : quickRegion ? REGION_LABELS[quickRegion as keyof typeof REGION_LABELS] : undefined,
    settings.region ? settings.regionSigungu : undefined,
    settings.jobCategories.length === 1 ? jobCategoryLabel(settings.jobCategories[0]) : undefined,
  ]
    .filter(Boolean)
    .join(" ");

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

  return (
    <div className="overflow-hidden rounded-card bg-white">
      {/*
        알림 모두 받기: 누르도록 이끄는 줄. 바탕을 칠하면 회색 페이지 바탕과 겹쳐 보여, 카드 안 유일한 파랑(꽉 찬 아이콘)과 "추천" 표시로 띄운다.
        줄 전체가 스위치 하나다 - 눈이 가는 아이콘 · 제목을 눌러도 켜진다(오른쪽 끝 작은 스위치만 누를 수 있으면 멀고 놓친다).
        꺼져 있을 땐 스위치를 연한 파랑으로 둬 아이콘과 이어지게, "여기를 켜면 된다"가 보이게 한다.
        마우스를 올리면 옅은 파랑. 회색(slate-50)은 페이지 바탕과 거의 같아 줄이 바탕에 녹아 보였다.
        아이콘은 아래 두 줄과 같은 자리에 둬 글줄 시작을 맞춘다.
      */}
      <button
        type="button"
        role="switch"
        aria-checked={allOn}
        aria-labelledby="alert-all"
        disabled={pending}
        onClick={toggleAll}
        className="group flex w-full cursor-pointer items-center gap-4 border-b border-slate-100 p-5 text-left transition-colors hover:bg-baro-blue-50 active:bg-baro-blue-100 sm:px-7 sm:py-6"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-baro-blue text-white">
          <BellRing className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-title-3 font-bold text-slate-900">
            <span id="alert-all">알림 모두 받기</span>
            {/* 둘 다 켜지면 숨기되 자리는 남긴다. 뺐다 넣었다 하면 줄 높이가 바뀌어 제목이 들썩인다. */}
            <span
              className={cn(
                // 줄에 마우스를 올리면 줄이 같은 옅은 파랑이 되므로, 표시는 흰 바탕으로 바꿔 모양을 지킨다.
                "rounded-full bg-baro-blue-50 px-2 py-0.5 text-body-3 font-semibold text-baro-blue-600 group-hover:bg-white group-active:bg-white",
                allOn && "invisible",
              )}
            >
              추천
            </span>
          </span>
          {/* 꺼져 있고 셀 공고가 있으면 내 조건의 숫자를 파랑으로. 뭉뚱그린 혜택보다 "내 지역 몇 건"이 켜게 만든다. */}
          {!allOn && recentJobCount > 0 && countLabel ? (
            <span className="mt-1.5 block text-body-2 font-semibold break-keep text-baro-blue-600">
              {countLabel} 새 공고가 최근 일주일 동안 <strong className="font-bold">{recentJobCount.toLocaleString("ko-KR")}건</strong> 올라왔어요
            </span>
          ) : (
            <span className="mt-1.5 block text-body-2 font-medium break-keep text-slate-600">{inApp ? "새 공고도, 교육 혜택 소식도 놓치지 않아요." : "새 공고도, 자격증 할인 소식도 놓치지 않아요."}</span>
          )}
        </span>
        <SwitchTrack checked={allOn} offClassName="bg-baro-blue-300/70" />
      </button>

      {/* 카카오톡 공고 알림 */}
      <div className="flex items-center gap-4 p-5 sm:px-7 sm:py-6">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <MessageCircle className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p id="alert-job" className="text-body-1 font-semibold text-slate-900">
            카카오톡 공고 알림
          </p>
          <p className="mt-1.5 text-body-2 font-medium break-keep text-slate-600">
            {settings.enabled ? `매일 아침 10시 · ${jobAlertSummary(settings)}` : "집 근처 새 공고를 카카오톡으로 하루 1건 보내드려요."}
          </p>
        </div>
        {/* 시간은 못 바꾸니, "바꾸기"를 설명 줄(10시) 옆이 아니라 스위치 옆에 둔다. */}
        {settings.enabled && (
          <button
            type="button"
            aria-label="지역 · 직종 바꾸기"
            onClick={() => setOpen(true)}
            className="-mr-1 h-11 shrink-0 px-1 text-body-2 font-semibold text-slate-700 underline underline-offset-4"
          >
            바꾸기
          </button>
        )}
        <Switch checked={jobOn} labelledBy="alert-job" disabled={pending} onClick={toggleJob} />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="flex max-h-[min(90dvh,760px)] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-card bg-white p-0 sm:max-w-2xl"
        >
          <div className="flex items-start gap-4 px-5 pt-6 pb-5 sm:px-7">
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-title-3 font-bold text-slate-900">어떤 공고를 받을까요?</DialogTitle>
              <DialogDescription className="mt-2 text-body-1 leading-normal font-medium break-keep text-slate-700">
                고른 조건의 새 공고를 매일 아침 10시에 카카오톡으로 하루 1건 보내드려요.
              </DialogDescription>
            </div>
            <button
              type="button"
              aria-label="닫기"
              onClick={() => setOpen(false)}
              className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"
            >
              <X className="size-5" />
            </button>
          </div>
          <JobAlertSettingsForm initial={settings} suggestedRegion={suggestedRegion} onSaved={() => setOpen(false)} />
        </DialogContent>
      </Dialog>

      {/* 교육 과정 · 이벤트 소식 (광고성 정보 수신 동의) */}
      <div className="flex items-center gap-4 border-t border-slate-100 p-5 sm:px-7 sm:py-6">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <Megaphone className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p id="alert-marketing" className="text-body-1 font-semibold break-keep text-slate-900">
            교육 과정 · 이벤트 소식 받기
          </p>
          <p className="mt-1.5 text-body-2 font-medium break-keep text-slate-600">
            {/* 앱은 "할인" 대신 "혜택"(할인을 포함하는 말이라 동의 범위는 같다) */}
            광고성 정보 수신에 동의하면 자격증 과정, {inApp ? "혜택" : "할인"}, 이벤트 소식을 카카오톡 · 문자 · 앱 알림으로 보내드려요.
          </p>
        </div>
        <Switch
          checked={marketingOn}
          labelledBy="alert-marketing"
          disabled={pending}
          onClick={() => run({ marketing: !marketingOn }, () => saveMarketing(!marketingOn))}
        />
      </div>

      {error && <p className="px-5 pb-5 text-body-3 font-medium text-red-600 sm:px-7">{error}</p>}
    </div>
  );
}

function Switch({
  checked,
  labelledBy,
  disabled,
  onClick,
}: {
  checked: boolean;
  labelledBy: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      disabled={disabled}
      onClick={onClick}
      className="relative tap-44 shrink-0"
    >
      <SwitchTrack checked={checked} />
    </button>
  );
}

/** 스위치 모양만. 누르는 일은 감싼 단추가 맡는다(맨 윗줄은 줄 전체가 단추). */
function SwitchTrack({ checked, offClassName = "bg-slate-300" }: { checked: boolean; offClassName?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative block h-7 w-12 shrink-0 rounded-full transition-colors duration-200",
        checked ? "bg-baro-blue" : offClassName,
      )}
    >
      <span
        className={cn(
          "absolute top-1 left-1 size-5 rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none",
          checked && "translate-x-5",
        )}
      />
    </span>
  );
}
