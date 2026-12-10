"use client";

import { unstable_rethrow, useRouter } from "next/navigation";

import { useState } from "react";
import Image from "next/image";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import {
  DESIRED_START_TIMING_LABELS,
  EMPLOYMENT_STATUS_LABELS,
  REGION_LABELS,
  WORK_TYPE_LABELS,
} from "@/lib/labels";
import { JOB_CATEGORY_OPTIONS, QUALIFICATION_OPTIONS } from "@/features/profile/profile-form-fields";
import { CustomQualificationInput } from "@/features/profile/custom-qualification-input";
import { saveOnboardingProfileAction, skipOnboardingProfileAction } from "./onboarding-actions";
import type { CareerProfile, WorkType } from "@/types";

type StepId =
  | "employmentStatus"
  | "region"
  | "desiredStartTiming"
  | "desiredSalary"
  | "desiredWorkTypes"
  | "desiredJobCategories"
  | "heldQualifications"
  | "isOpenToTraining"
  | "contact";

type GroupKey = "basic" | "condition" | "target" | "contact";

/** 진행 표시의 주 단위. 직업진단·지원금찾기와 같은 방식으로 문항을 대분류로 묶는다. */
const GROUPS: { key: GroupKey; label: string }[] = [
  { key: "basic", label: "기본 정보" },
  { key: "condition", label: "희망 조건" },
  { key: "target", label: "희망 직종" },
  { key: "contact", label: "알림 받기" },
];

interface StepConfig {
  id: StepId;
  group: GroupKey;
  title: string;
  description?: string;
}

const STEPS: StepConfig[] = [
  { id: "employmentStatus", group: "basic", title: "현재 취업상태를 알려주세요" },
  { id: "region", group: "basic", title: "어느 지역에서 일하고 싶으신가요?" },
  { id: "desiredStartTiming", group: "condition", title: "언제부터 일하고 싶으신가요?" },
  {
    id: "desiredSalary",
    group: "condition",
    title: "희망하는 월급 수준은 어느 정도인가요?",
    description: "가까운 구간을 골라주세요. 정하지 않았다면 그대로 넘어가도 괜찮아요.",
  },
  {
    id: "desiredWorkTypes",
    group: "condition",
    title: "어떤 형태로 일하고 싶으신가요?",
    description: "복수 선택 가능해요.",
  },
  { id: "isOpenToTraining", group: "condition", title: "직업훈련·교육 과정에 참여할 의향이 있으신가요?" },
  {
    id: "desiredJobCategories",
    group: "target",
    title: "관심 있는 직종을 골라주세요",
    description: "복수 선택 가능해요.",
  },
  {
    id: "heldQualifications",
    group: "target",
    title: "보유하고 있는 자격증이 있다면 선택해주세요",
    description: "선택사항이에요. 없으면 그대로 넘어가주세요.",
  },
  {
    id: "contact",
    group: "contact",
    title: "맞춤 정보를 알림톡으로 받아보시겠어요?",
    description: "받을 수 있는 지원금·교육 제도가 열릴 때 먼저 알려드려요.",
  },
];

interface Answers {
  employmentStatus?: string;
  region?: string;
  desiredStartTiming?: string;
  desiredSalaryMin?: number;
  desiredSalaryMax?: number;
  desiredWorkTypes: WorkType[];
  desiredJobCategories: string[];
  heldQualifications: string[];
  isOpenToTraining?: boolean;
  phone: string;
  email: string;
  marketingConsent: boolean;
}

function ChipButton({
  selected,
  onClick,
  indicator = "none",
  compact = false,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  indicator?: "none" | "radio" | "check";
  /** 선택지가 많은 문항(직종 · 자격증)을 두 칸으로 놓을 때: 높이 · 여백 · 글자를 한 단계 줄여 한 화면에 다 들어오게 한다. */
  compact?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        /* 표시(동그라미 · 네모)가 있으면 글자를 그 옆에 붙여 왼쪽부터 읽힌다. 가운데 글자에 왼쪽 끝 표시는 줄이 안 맞아 보였다. */
        "flex items-center rounded-xl border bg-white font-medium break-keep",
        compact ? "min-h-12 gap-2 px-3 py-2 text-body-3 leading-snug" : "min-h-14 gap-3 px-4 py-3.5 text-body-2",
        indicator === "none" ? "justify-center text-center" : "justify-start text-left",
        selected
          ? "border-brand-blue-600 bg-brand-blue-50 text-baro-blue-600"
          : "border-border text-slate-700",
      )}
    >
      {indicator === "radio" && (
        <span
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full border-2",
            selected ? "border-brand-blue-600" : "border-slate-300",
          )}
        >
          {selected && <span className="size-2.5 rounded-full bg-brand-blue-600" />}
        </span>
      )}
      {indicator === "check" && (
        <span
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-sm border-2",
            selected ? "border-brand-blue-600 bg-brand-blue-600 text-white" : "border-slate-300",
          )}
        >
          {selected && <Check className="size-3.5" />}
        </span>
      )}
      {children}
    </button>
  );
}

/*
  희망 월급은 숫자를 직접 치지 않고 구간에서 고른다(만원). 최소 · 최대 두 칸에 숫자를 넣는 건
  휴대폰 숫자판에 익숙하지 않은 분께 어렵고, 무엇을 넣어야 할지도 막막했다.
*/
const SALARY_RANGES: { label: string; min?: number; max?: number }[] = [
  { label: "200만 원 미만", max: 200 },
  { label: "200만 ~ 250만 원", min: 200, max: 250 },
  { label: "250만 ~ 300만 원", min: 250, max: 300 },
  { label: "300만 ~ 400만 원", min: 300, max: 400 },
  { label: "400만 원 이상", min: 400 },
];

/* 지역은 관공서 서식과 같은 순서로: 특별 · 광역시 먼저, 이어 도. */
const REGION_ORDER = [
  "seoul", "busan", "daegu", "incheon", "gwangju", "daejeon", "ulsan", "sejong",
  "gyeonggi", "gangwon", "chungbuk", "chungnam", "jeonbuk", "jeonnam", "gyeongbuk", "gyeongnam", "jeju",
] as const;

/* 띄어쓰기 없는 긴 자격 이름은 두 칸 배치에서 넘친다. 보이는 글자에만 끊을 자리(폭 없는 공백)를 넣는다. 저장하는 이름은 그대로다. */
const QUALIFICATION_DISPLAY: Record<string, string> = {
  장애영유아보육교사: "장애영유아\u200b보육교사",
};

const TEXT_INPUT_CLASS =
  "h-14 w-full rounded-xl border border-slate-300 bg-white px-4 text-body-1 font-medium text-slate-800 placeholder:text-slate-500 focus:border-brand-blue-400 focus:outline-none";

/* 환영 화면 색종이 조각(오리 그림 칸 208px 기준 자리, px). 색은 오리 모자 · 가방의 파랑과 부리의 노랑. */
const CONFETTI_BLUE = "#2F6BFF";
const CONFETTI_SKY = "#9CC2FF";
const CONFETTI_YELLOW = "#FFC533";
const WELCOME_CONFETTI: { top: number; left?: number; right?: number; w: number; h: number; rotate?: number; color: string }[] = [
  { top: -10, left: 44, w: 8, h: 18, rotate: -28, color: CONFETTI_BLUE },
  { top: 10, left: 4, w: 11, h: 11, color: CONFETTI_YELLOW },
  { top: 44, left: -20, w: 16, h: 7, rotate: 32, color: CONFETTI_SKY },
  { top: 86, left: -26, w: 7, h: 7, color: CONFETTI_BLUE },
  { top: -12, right: 52, w: 9, h: 9, color: CONFETTI_SKY },
  { top: 6, right: 10, w: 8, h: 18, rotate: 34, color: CONFETTI_YELLOW },
  { top: 48, right: -22, w: 9, h: 9, color: CONFETTI_BLUE },
  { top: 92, right: -24, w: 15, h: 7, rotate: -30, color: CONFETTI_SKY },
];

/*
  가입하기 전에 가려던 곳(next)의 이름. 앱 홈에서 "지원금 찾기"를 눌러 가입한 사람은 지원금을 찾으러 온 것이라,
  가입 직후 기본 정보 질문이 먼저 나오면 "이것도 해야 하나" 싶다. 환영 화면에서 그곳으로 바로 가는 길을 이름으로 보여준다.
*/
const WELCOME_DESTINATIONS: [RegExp, string][] = [
  [/^\/benefits(?:[/?]|$)/, "지원금 찾기"],
  [/^\/assessment(?:[/?]|$)/, "직업진단"],
];

export function OnboardingWizard({
  careerProfile,
  next,
  needsPhone,
  needsEmail,
  initialEmail,
  needsMarketingConsent,
  heldQualificationNames = [],
  justSignedUp = false,
}: {
  careerProfile: CareerProfile | null;
  next: string;
  /** 가입 직후 진입인지. 그때만 질문 앞에 환영 화면을 보여준다. 마이페이지에서 이어서 할 때는 바로 질문으로 간다. */
  justSignedUp?: boolean;
  /** 가입 때 연락처를 비워둔 사용자에게만 묻는다. */
  needsPhone: boolean;
  /** 이메일이 비어 있으면(소셜 가입 등) 연락처 단계에서 함께 묻는다. 선택 입력. */
  needsEmail: boolean;
  /** 소셜 제공자가 준 이메일 등 미리 채울 값. */
  initialEmail?: string;
  /** 가입 때 수신동의를 하지 않은 사용자에게만 묻는다. */
  needsMarketingConsent: boolean;
  /** Career DB(user_qualifications)에 이미 등록된 보유 자격. 자격 스텝을 미리 채운다. */
  heldQualificationNames?: string[];
}) {
  // 연락처도 동의도 이미 받은 사용자에게는 알림 단계 자체를 만들지 않는다.
  const askContact = needsPhone || needsEmail || needsMarketingConsent;
  const steps = askContact ? STEPS : STEPS.filter((s) => s.id !== "contact");
  const groups = GROUPS.filter((g) => steps.some((s) => s.group === g.key));

  /*
    가입 직후에는 질문에 앞서 환영 화면 한 장을 먼저 보여준다. 가입이 끝났다는 것, 왜 묻는지, 넘어가도 된다는 것을
    첫 질문 위 카드로 알렸더니 문항에 묻혀 읽히지 않았고 선택지도 아래로 밀렸다.
    마이페이지에서 이어 할 때는 이미 회원이라 바로 질문으로 들어간다.
  */
  const router = useRouter();
  const [showWelcome, setShowWelcome] = useState(justSignedUp);
  const destination = WELCOME_DESTINATIONS.find(([re]) => re.test(next))?.[1];
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({
    employmentStatus: careerProfile?.employmentStatus,
    region: careerProfile?.region,
    desiredStartTiming: careerProfile?.desiredStartTiming,
    desiredSalaryMin: careerProfile?.desiredSalaryMin,
    desiredSalaryMax: careerProfile?.desiredSalaryMax,
    desiredWorkTypes: careerProfile?.desiredWorkTypes ?? [],
    desiredJobCategories: careerProfile?.desiredJobCategories ?? [],
    // 목록에 없는 이름은 직접 입력 칩으로 보인다.
    heldQualifications: heldQualificationNames,
    isOpenToTraining: careerProfile?.isOpenToTraining,
    phone: "",
    email: initialEmail ?? "",
    marketingConsent: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const baseStep = steps[stepIndex];
  /* 동의를 이미 물었거나 받은 사람에게 알림 단계는 연락처만 남는다. 제목도 그에 맞춘다. */
  const step =
    baseStep.id === "contact" && !needsMarketingConsent
      ? { ...baseStep, title: "연락처를 알려주세요", description: "채용 소식이나 상담 연락을 드릴 때 써요." }
      : baseStep;
  const isLast = stepIndex === steps.length - 1;

  const groupIndex = groups.findIndex((g) => g.key === step.group);
  const groupSteps = steps.filter((s) => s.group === step.group);
  const posInGroup = groupSteps.findIndex((s) => s.id === step.id);

  /*
   * 진행 바는 프로필 입력 분류만 나타낸다. "알림 받기"는 한 단계뿐이라 칸을 주면
   * 0에서 100으로 튀기만 하고 진행을 보여주지 못한다. 프로필 입력이 끝난 뒤의
   * 선택 단계이므로, 그 단계에서는 앞 구간을 모두 채운 상태로 둔다.
   */
  const progressGroups = groups.filter((g) => g.key !== "contact");
  const onContactStep = step.group === "contact";

  function segmentFill(i: number) {
    if (onContactStep || i < groupIndex) return 100;
    if (i > groupIndex) return 0;
    /*
     * 지금 밟고 있는 문항까지 채운다. posInGroup만 세면 그룹의 첫 문항에서 칸이 0%라
     * 세 번째 그룹에 들어와 있는데도 아직 두 번째 단계처럼 읽혔다.
     */
    return groupSteps.length > 0 ? ((posInGroup + 1) / groupSteps.length) * 100 : 0;
  }

  function update(patch: Partial<Answers>) {
    setAnswers((prev) => ({ ...prev, ...patch }));
    setError(null);
  }

  function handlePrev() {
    setError(null);
    /*
      첫 질문에서 뒤로: 가입 직후면 환영 화면으로, 마이페이지에서 이어 하던 사람은 왔던 화면으로 돌아간다.
      앱은 이 화면에서 위쪽 줄(← 내 정보 입력)을 그리지 않아(app-top-bar.tsx SELF_HEADED) 이 화살표가 유일한 뒤로가기다.
    */
    if (stepIndex === 0) {
      if (justSignedUp) setShowWelcome(true);
      else if (window.history.length > 1) router.back();
      else router.push(next);
      return;
    }
    setStepIndex((i) => Math.max(i - 1, 0));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleNext() {
    if (!isLast) {
      setStepIndex((i) => Math.min(i + 1, steps.length - 1));
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const result = await saveOnboardingProfileAction({
        next,
        employmentStatus: answers.employmentStatus,
        region: answers.region,
        desiredStartTiming: answers.desiredStartTiming,
        desiredSalaryMin: answers.desiredSalaryMin,
        desiredSalaryMax: answers.desiredSalaryMax,
        desiredWorkTypes: answers.desiredWorkTypes,
        desiredJobCategories: answers.desiredJobCategories,
        heldQualifications: answers.heldQualifications,
        isOpenToTraining: answers.isOpenToTraining,
        phone: askContact ? answers.phone : undefined,
        email: needsEmail ? answers.email : undefined,
        marketingConsent: needsMarketingConsent ? answers.marketingConsent : undefined,
      });
      // 성공하면 서버에서 redirect하므로 여기로 돌아오지 않는다.
      setError(result?.phoneError ?? result?.error ?? null);
      setSubmitting(false);
    } catch (err) {
      // 성공 시 서버가 redirect()로 던지는 신호까지 여기서 잡으면
      // 화면 이동은 되면서 "오류" 문구만 남는다. 내부 신호는 먼저 되던진다.
      unstable_rethrow(err);
      setError("저장하는 중 문제가 발생했어요. 다시 시도해주세요.");
      setSubmitting(false);
    }
  }

  async function handleSkip() {
    setSubmitting(true);
    try {
      await skipOnboardingProfileAction(next);
    } catch (err) {
      unstable_rethrow(err);
      setSubmitting(false);
    }
  }

  if (showWelcome) {
    return (
      <div data-wizard="true" className="draft3-theme flex min-h-[calc(100vh-4rem)] flex-col bg-white pb-48">
        {/*
          앱 첫 실행 온보딩(features/app-shell/app-launch.tsx)과 같은 틀: 둥근 그림 + 제목 + 설명 + 큰 버튼.
          그림은 앱 홈의 3D 오리(public/app-home, 공고 완료 화면 app-boss-done.tsx 와 같은 오리)가 손을 흔들며 맞는다.
        */}
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 text-center">
          <div aria-hidden className="relative size-52">
            <span className="absolute inset-0 rounded-full bg-baro-blue-50" />
            <span className="absolute bottom-[26px] left-1/2 h-3 w-24 -translate-x-1/2 rounded-[50%] bg-[#1B2B4B]/10 blur-[3px]" />
            <span className="ah-grow absolute inset-x-0 bottom-3 mx-auto block size-44">
              <Image
                src="/app-home/duck3d-4.png"
                alt=""
                width={384}
                height={384}
                priority
                className="ah-bob absolute inset-0 size-full origin-bottom"
              />
            </span>
            {/* 오리 둘레에 흩날리는 색종이. 귀퉁이에 폭죽 그림 하나를 붙였더니 스티커처럼 따로 놀아, 조각을 양쪽에 고루 뿌린다. */}
            {WELCOME_CONFETTI.map((c, i) => (
              <span
                key={i}
                className="ah-grow absolute"
                style={{
                  top: c.top,
                  left: c.left,
                  right: c.right,
                  width: c.w,
                  height: c.h,
                  rotate: `${c.rotate ?? 0}deg`,
                  borderRadius: 999,
                  backgroundColor: c.color,
                  animationDelay: `${250 + i * 60}ms`,
                  animationFillMode: "backwards",
                }}
              />
            ))}
          </div>
          <p className="mt-7 text-body-2 font-semibold text-baro-blue">환영해요</p>
          <h2 className="mt-1.5 text-[1.625rem] leading-[1.4] font-extrabold tracking-[-0.02em] break-keep text-slate-900">
            가입이 완료되었어요
          </h2>
          <p className="mt-3 max-w-[18rem] text-body-1 leading-[1.6] font-medium break-keep text-slate-600">
            {destination
              ? `기본 정보는 나중에 적어도 괜찮아요. 바로 ${destination}로 가실 수 있어요.`
              : "몇 가지만 알려주시면 딱 맞는 정보를 찾아드려요."}
          </p>
          {/* 답하면 무엇을 받는지 한눈에. 문장 속에 묻혀 있던 두 가지를 꺼내 보여준다. */}
          <ul className="mt-6 grid w-full max-w-[20rem] grid-cols-2 gap-2.5">
            {[
              { icon: "/app-home/ic3d-briefcase.png", label: "맞춤 채용공고" },
              { icon: "/app-home/ic3d-pouch.png", label: "받을 수 있는 지원금" },
            ].map((item) => (
              <li key={item.label} className="flex flex-col items-center gap-2 rounded-2xl bg-slate-50 px-3 py-4">
                <Image src={item.icon} alt="" width={256} height={256} className="size-11" />
                <span className="text-body-3 font-semibold break-keep text-slate-700">{item.label}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-40 bg-white pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto max-w-xl px-4 pb-6">
            <Button
              onClick={() => {
                setShowWelcome(false);
                window.scrollTo({ top: 0 });
              }}
              disabled={submitting}
              className="h-14 w-full rounded-xl bg-atomic-blue-600 text-body-1 font-semibold text-white"
            >
              {destination ? "기본 정보 먼저 적기" : "시작하기"}
            </Button>
            {/* 가려던 곳이 있으면 "나중에 하기"를 글자 단추가 아니라 같은 크기의 버튼으로: 두 길이 같은 무게로 보여야 한다. */}
            <button
              type="button"
              onClick={handleSkip}
              disabled={submitting}
              className={cn(
                "flex w-full items-center justify-center rounded-xl disabled:opacity-40",
                destination
                  ? "mt-2.5 h-14 border border-slate-300 bg-white text-body-1 font-semibold text-slate-800"
                  : "mt-2 h-12 text-body-2 font-medium text-slate-600",
              )}
            >
              {submitting ? (
                <Loader2 className="size-5 animate-spin" />
              ) : destination ? (
                `나중에 하고 ${destination}로 가기`
              ) : (
                "나중에 하기"
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    // data-wizard: 한 번에 하나만 묻는 화면이라 globals.css에서 푸터를 숨긴다.
    <div data-wizard="true" className="draft3-theme min-h-[calc(100vh-4rem)] bg-white pb-32">
      {/* 웹은 위 머리글(4rem) 아래에 붙고, 앱은 위쪽 줄이 없어 상태바 바로 아래에 붙는다. */}
      <div className="sticky top-16 z-30 in-[.ah-app]:top-[env(safe-area-inset-top)]">
        <div className="flex gap-1.5 bg-white px-4 pt-3">
          {progressGroups.map((g, i) => (
            <div key={g.key} className="h-1.5 flex-1 overflow-hidden rounded-full bg-atomic-mono-200">
              <div
                className="h-full rounded-full bg-atomic-blue-600 transition-[width] duration-300"
                style={{ width: `${segmentFill(i)}%` }}
              />
            </div>
          ))}
        </div>
        {/*
          문항 영역과 같은 폭·패딩을 써서 뒤로가기 화살표가 아래 선택지 박스와 왼쪽 라인을 맞춘다.
          오른쪽은 진단과 달리 "나중에 하기"가 들어간다. 입력이 선택이라는 걸 어느 단계에서든
          알 수 있어야 해서 화면마다 노출한다.
        */}
        <div className="relative mx-auto flex max-w-xl items-center bg-white/90 px-4 py-3 backdrop-blur">
          <button
            type="button"
            onClick={handlePrev}
            disabled={submitting}
            aria-label={stepIndex === 0 ? "뒤로" : "이전 단계"}
            className="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-600 disabled:pointer-events-none disabled:opacity-30"
          >
            <ArrowLeft className="size-5" />
          </button>
          {/*
            좌우 버튼 폭이 달라(화살표 36px vs "나중에 하기") flex로 나눠서는 가운데가 맞지 않는다.
            컨테이너 기준 절대 중앙에 놓고, 좌우 버튼과 겹치지 않게 폭만 제한한다.
          */}
          <span className="pointer-events-none absolute left-1/2 max-w-[45%] -translate-x-1/2 truncate text-body-3 font-semibold text-brand-blue-600">
            {onContactStep && !needsMarketingConsent ? "연락처" : groups[groupIndex]?.label}
          </span>
          <button
            type="button"
            onClick={handleSkip}
            disabled={submitting}
            className="relative tap-44 -mr-2 ml-auto shrink-0 rounded-lg px-2 py-1.5 text-body-3 font-medium text-slate-600 disabled:opacity-40"
          >
            나중에 하기
          </button>
        </div>
      </div>

      <div className="mx-auto mt-5 max-w-xl px-4">
        {/* 한 단계뿐인 분류에서 "1/1"은 알려주는 게 없다. */}
        {groupSteps.length > 1 && (
          <p className="text-center text-body-2 font-semibold text-slate-900">
            {posInGroup + 1}/{groupSteps.length}
          </p>
        )}
        {/* 진단·지원금 위저드와 같은 규칙: 어절 중간 잘림 방지 + 두 줄 길이 균형 + 살짝 여유 있는 줄간격. */}
        <h2
          className={cn(
            "text-center text-title-2 leading-[1.4] font-extrabold break-keep text-balance text-slate-900",
            groupSteps.length > 1 && "mt-3",
          )}
        >
          {step.title}
        </h2>
        {step.description && (
          <p className="mt-3 text-center text-body-2-reading font-medium break-keep text-slate-600">{step.description}</p>
        )}

        <div className="mt-6">
          <StepBody answers={answers} step={step} needsPhone={needsPhone} needsEmail={needsEmail} needsMarketingConsent={needsMarketingConsent} onChange={update} />
        </div>

        {error && <p className="mt-6 text-center text-body-3 font-medium text-red-500">{error}</p>}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-white via-white to-transparent pt-6 pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-xl px-4 pb-5">
          <Button
            onClick={handleNext}
            disabled={submitting}
            className="h-14 w-full rounded-xl bg-atomic-blue-600 text-body-1 font-semibold text-white"
          >
            {submitting ? <Loader2 className="size-5 animate-spin" /> : isLast ? "저장하고 시작하기" : "다음"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function StepBody({
  step,
  answers,
  needsPhone,
  needsEmail,
  needsMarketingConsent,
  onChange,
}: {
  step: StepConfig;
  answers: Answers;
  needsPhone: boolean;
  /** 이메일이 비어 있으면(소셜 가입 등) 연락처 단계에서 함께 묻는다. 선택 입력. */
  needsEmail: boolean;
  /** 소셜 제공자가 준 이메일 등 미리 채울 값. */
  initialEmail?: string;
  needsMarketingConsent: boolean;
  onChange: (patch: Partial<Answers>) => void;
}) {
  switch (step.id) {
    case "employmentStatus":
      return (
        <div className="flex flex-col gap-2">
          {Object.entries(EMPLOYMENT_STATUS_LABELS).map(([code, label]) => (
            <ChipButton
              key={code}
              indicator="radio"
              selected={answers.employmentStatus === code}
              onClick={() => onChange({ employmentStatus: code })}
            >
              {label}
            </ChipButton>
          ))}
        </div>
      );

    case "region":
      return (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {REGION_ORDER.map((code) => [code, REGION_LABELS[code]] as const).map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => onChange({ region: code })}
              className={cn(
                "min-h-12 rounded-xl border bg-white px-3 py-3 text-body-2 font-medium",
                answers.region === code
                  ? "border-brand-blue-600 bg-brand-blue-50 text-baro-blue-600"
                  : "border-border text-slate-700",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      );

    case "desiredStartTiming":
      return (
        <div className="flex flex-col gap-2">
          {Object.entries(DESIRED_START_TIMING_LABELS).map(([code, label]) => (
            <ChipButton
              key={code}
              indicator="radio"
              selected={answers.desiredStartTiming === code}
              onClick={() => onChange({ desiredStartTiming: code })}
            >
              {label}
            </ChipButton>
          ))}
        </div>
      );

    case "desiredSalary":
      return (
        <div className="flex flex-col gap-2">
          {SALARY_RANGES.map((range) => {
            const selected = answers.desiredSalaryMin === range.min && answers.desiredSalaryMax === range.max;
            return (
              <ChipButton
                key={range.label}
                indicator="radio"
                selected={selected}
                /* 고른 걸 다시 누르면 비운다 - 선택 문항이라 되돌릴 길이 있어야 한다. */
                onClick={() =>
                  onChange(
                    selected
                      ? { desiredSalaryMin: undefined, desiredSalaryMax: undefined }
                      : { desiredSalaryMin: range.min, desiredSalaryMax: range.max },
                  )
                }
              >
                {range.label}
              </ChipButton>
            );
          })}
        </div>
      );

    case "desiredWorkTypes":
      return (
        <div className="grid grid-cols-2 gap-3">
          {Object.entries(WORK_TYPE_LABELS).map(([code, label]) => {
            const value = code as WorkType;
            const selected = answers.desiredWorkTypes.includes(value);
            return (
              <ChipButton
                key={code}
                indicator="check"
                selected={selected}
                onClick={() =>
                  onChange({
                    desiredWorkTypes: selected
                      ? answers.desiredWorkTypes.filter((v) => v !== value)
                      : [...answers.desiredWorkTypes, value],
                  })
                }
              >
                {label}
              </ChipButton>
            );
          })}
        </div>
      );

    case "desiredJobCategories":
      return (
        <div className="grid grid-cols-2 gap-2">
          {JOB_CATEGORY_OPTIONS.map((opt) => {
            const selected = answers.desiredJobCategories.includes(opt.code);
            return (
              <ChipButton
                key={opt.code}
                compact
                indicator="check"
                selected={selected}
                onClick={() =>
                  onChange({
                    desiredJobCategories: selected
                      ? answers.desiredJobCategories.filter((v) => v !== opt.code)
                      : [...answers.desiredJobCategories, opt.code],
                  })
                }
              >
                {opt.label}
              </ChipButton>
            );
          })}
        </div>
      );

    case "heldQualifications":
      return (
        /* 13개를 한 줄씩 놓으면 절반이 "다음" 버튼 아래로 밀린다. 두 칸으로 놓아 한 화면에서 훑어보게 한다. */
        <div className="grid grid-cols-2 gap-2">
          {QUALIFICATION_OPTIONS.map((name) => {
            const selected = answers.heldQualifications.includes(name);
            return (
              <ChipButton
                key={name}
                compact
                indicator="check"
                selected={selected}
                onClick={() =>
                  onChange({
                    heldQualifications: selected
                      ? answers.heldQualifications.filter((v) => v !== name)
                      : [...answers.heldQualifications, name],
                  })
                }
              >
                {QUALIFICATION_DISPLAY[name] ?? name}
              </ChipButton>
            );
          })}
          {/* 목록에 없는 자격은 목록 아래 칸에 직접 적는다. 적은 것도 같은 배열에 들어간다. */}
          <CustomQualificationInput
            className="col-span-2 mt-1"
            values={answers.heldQualifications.filter((n) => !QUALIFICATION_OPTIONS.includes(n))}
            reserved={QUALIFICATION_OPTIONS}
            onChange={(custom) =>
              onChange({
                heldQualifications: [
                  ...answers.heldQualifications.filter((n) => QUALIFICATION_OPTIONS.includes(n)),
                  ...custom,
                ],
              })
            }
          />
        </div>
      );

    case "isOpenToTraining":
      return (
        <div className="grid grid-cols-2 gap-3">
          <ChipButton
            indicator="radio"
            selected={answers.isOpenToTraining === true}
            onClick={() => onChange({ isOpenToTraining: true })}
          >
            있어요
          </ChipButton>
          <ChipButton
            indicator="radio"
            selected={answers.isOpenToTraining === false}
            onClick={() => onChange({ isOpenToTraining: false })}
          >
            없어요
          </ChipButton>
        </div>
      );

    case "contact":
      return (
        <div className="flex flex-col gap-5">
          {needsPhone && (
            <label className="block">
              <span className="text-body-2 font-semibold text-slate-800">휴대전화번호</span>
              <input
                type="tel"
                autoComplete="tel"
                value={answers.phone}
                onChange={(e) => onChange({ phone: e.target.value })}
                className={cn(TEXT_INPUT_CLASS, "mt-2")}
                placeholder="010-1234-5678"
              />
            </label>
          )}
          {needsEmail && (
            <label className="block">
              <span className="text-body-2 font-semibold text-slate-800">
                이메일 <span className="font-medium text-slate-600">(선택)</span>
              </span>
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                value={answers.email}
                onChange={(e) => onChange({ email: e.target.value })}
                className={cn(TEXT_INPUT_CLASS, "mt-2")}
                placeholder="example@email.com"
              />
              <span className="mt-1.5 block text-body-3 font-medium break-keep text-slate-600">이력서에 적히는 연락용 이메일이에요. 나중에 채워도 괜찮아요.</span>
            </label>
          )}
          {needsMarketingConsent && (
            <label className="flex items-start gap-2.5 rounded-xl bg-gov-surface px-4 py-3.5 text-body-3 font-medium break-keep text-slate-700">
              <Checkbox
                className="mt-0.5"
                checked={answers.marketingConsent}
                onCheckedChange={(v) => onChange({ marketingConsent: v === true })}
              />
              <span>지원금·교육훈련 안내와 서비스 소식을 알림톡으로 받는 데 동의해요. (선택 · 언제든 끌 수 있어요)</span>
            </label>
          )}
        </div>
      );

    default:
      return null;
  }
}
