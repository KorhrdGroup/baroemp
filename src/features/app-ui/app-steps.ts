import type { AppHomeStepId } from "@/services/app-home.service";

/*
  앱 "취업 준비 다섯 단계"의 문구 · 가는 곳. 앱 홈 다음 할 일(app-home.tsx)과 앱 마이 나의 취업 준비(app-my.tsx)가 함께 쓴다
  (확정안: 홈 다음 할 일과 마이 나의 취업 준비가 같은 STEPS, 12/8 사용자 결정 5). 단계 판정은 services/app-home.service loadAppHomeMember.
  설명 글은 확정안 문구 그대로. 줄이 바뀌어도 뜻 덩어리("맞는 공고" · "골라 드려요")가 갈라지지 않게 붙임 띄어쓰기( )로 묶는다.
*/
export const APP_STEPS: Record<AppHomeStepId, { label: string; why: string; href: string }> = {
  profile: {
    label: "희망 조건 적기",
    why: "적어 두면 맞는 공고를 골라 드려요",
    href: "/mypage/profile",
  },
  assessment: {
    label: "직업진단 받기",
    why: "나에게 맞는 일을 알아봐요",
    href: "/assessment",
  },
  support: {
    label: "지원금 찾기",
    why: "받을 수 있는 지원금을 알아봐요",
    href: "/benefits",
  },
  resume: {
    label: "이력서 쓰기",
    why: "지원할 때 낼 이력서를 만들어요",
    href: "/resume",
  },
  review: {
    label: "이력서 첨삭 받기",
    why: "지원하기 전에 이력서를 한 번 다듬어요",
    href: "/resume",
  },
};

export const APP_STEPS_ALL_DONE = {
  label: "취업 준비를 모두 마쳤어요",
  why: "오리가 다 자랐어요. 이제 맞는 공고에 지원해 보세요",
  href: "/jobs",
};

/**
 * 희망 조건 단계 · "바꾸기"가 가는 곳. 마이페이지와 같이: 적어 둔 게 있으면 고치는 화면, 처음이면 첫 설정 화면.
 * back = 첫 설정을 마친 뒤 돌아올 곳(마이에서 열면 "/mypage"). 없으면 첫 설정 화면의 기본(앱 홈).
 */
export function appProfileHref(filled: boolean, back?: string): string {
  if (filled) return APP_STEPS.profile.href;
  return back ? `/onboarding/profile?next=${encodeURIComponent(back)}` : "/onboarding/profile";
}

/** 단계가 가는 곳(희망 조건만 적어 둔 값에 따라 갈린다) */
export function appStepHref(id: AppHomeStepId, profileFilled: boolean, back?: string): string {
  return id === "profile" ? appProfileHref(profileFilled, back) : APP_STEPS[id].href;
}
