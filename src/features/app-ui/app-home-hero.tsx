import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { DuckFigure } from "./app-home-duck";

/*
  앱 홈 B안의 오리 상자(lib/experiments/home-ab.ts). 하늘색 칸 왼쪽에 글, 오른쪽에 오리. 누르면 그 일을 하러 간다.
  12/14: 로그인 전 맨 위 카드(HomeHero)와 회원 "다음 할 일" 안의 칸이 같은 모양이 되게 이 하나를 함께 쓴다. 오리는 한 화면에 하나만.
*/

/** 단계마다 그리는 크기(px). 그림 안에서 알 · 어린 오리가 작게 그려져 있어 앞 단계일수록 키운다 */
const DUCK_SIZE = [200, 195, 185, 160, 144];

export function HeroBox({
  href,
  eyebrow,
  children,
  cta,
  stage,
}: {
  href: string;
  eyebrow: string;
  /** 제목 */
  children: ReactNode;
  cta: string;
  /** 오리 단계(duckByDone) */
  stage: number;
}) {
  const size = DUCK_SIZE[stage];
  return (
    <Link
      href={href}
      // 12/11 피드백: 옅은 하늘색 한 가지는 회색 바탕과 섞여 보여, 왼위 옅은 하늘 → 오른아래 짙은 하늘 그라데이션 + 오리 뒤 흰 빛
      className="@container relative block overflow-hidden rounded-card bg-[linear-gradient(135deg,#E8F0FF_0%,#D6E4FF_55%,#BFD4FF_100%)] active:opacity-90"
    >
      <span aria-hidden className="pointer-events-none absolute -right-6 -bottom-10 size-48 rounded-full bg-white/55 blur-2xl" />
      {/* 회원 상자는 카드 안이라 더 좁다. 큰 글씨 + 작은 휴대폰(16em 아래)에서는 제목 · 오리를 줄여 제목을 두 줄로 지킨다 */}
      {/* 높이는 제목 두 줄 기준. 제목이 한 줄이어도 작은 글 · 제목은 위, 화살표 줄은 아래에 붙어 단계가 바뀌어도 자리가 같다(12/14) */}
      <span className="relative flex min-h-[170px] flex-col p-5 pr-32 [html[data-ah-big]_&]:pr-28 @max-[16em]:pr-24!">
        <span className="block text-body-2 font-semibold text-baro-blue-600">{eyebrow}</span>
        {children}
        {/* 큰 파란 단추는 화면에 하나만 두려고 글자로만. 두 줄이 되어도 화살표는 마지막 낱말 뒤에 붙는다 */}
        <span className="mt-auto block pt-2 text-body-2 font-semibold break-keep text-slate-800">
          {cta}
          {"\u00A0"}
          <ChevronRight className="inline size-4 align-[-0.15em]" aria-hidden />
        </span>
      </span>
      {/* 바닥 그림자 + 오리. 큰 글씨에서는 글 칸을 넓히려 조금 작게 */}
      <span
        aria-hidden
        className="pointer-events-none absolute right-1 bottom-3 block size-36 origin-bottom-right [html[data-ah-big]_&]:scale-[.78] @max-[16em]:scale-[.7]!"
      >
        <span className="absolute bottom-1 left-1/2 h-3 w-14 -translate-x-1/2 rounded-[50%] bg-[#1B2B4B]/10 blur-[2px]" />
        <span
          className="absolute left-1/2 block -translate-x-1/2"
          style={{ width: size, height: size, bottom: 3 - (size * 8) / 384 }}
        >
          <DuckFigure stage={stage} className="size-full" />
        </span>
      </span>
    </Link>
  );
}

/** 제목 글 모양. 로그인 전에는 화면의 큰 제목(h1), 회원은 "다음 할 일"(h2) 아래의 한 줄 */
export const HERO_TITLE = "mt-1 block text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900 @max-[16em]:text-title-3";

/** 로그인 전 맨 위 카드: 처음 온 사람에게 일자리 앱임을 알리고, 누르면 일자리 목록으로 간다 */
export function HomeHero() {
  return (
    <HeroBox href="/jobs" eyebrow="반가워요" cta="일자리 둘러보기" stage={4}>
      <h1 className={HERO_TITLE}>
        집 근처 일자리
        <br />
        같이 찾아봐요
      </h1>
    </HeroBox>
  );
}
