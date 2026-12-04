"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { zzUrl } from "./categories";
import { setCharStyle, useCharStyle } from "./char-style";

const VARIANTS = [
  // 확정안(12/4): 홈은 A 에 B 의 오늘의 추천을 다음 할 일과 묶고, 공고 목록 · 상세는 B, 지도는 C
  { id: "final", name: "확정안", fit: "홈 A + 오늘의 추천 · 목록 B · 지도 C", point: "오늘의 추천 카드(맞춤 공고 2건) · 다음 할 일 카드(구직활동 · 출석) · 조건별로 둘러보기(집 근처 · 시간제 · 공공 일자리 · 추천) · 지원금 · 자격증 · 상담", list: "B 공고 목록: 내 조건 카드 · 한 판에서 조건 바꾸기 · 정렬 나눔 단추 · 큰 카드. 상세도 B", map: "C 지도: 동네 이름 · 검색 · 시간 칩 · 지도 위 목록 단추 · 아래 판에 직종 그림과 가까운 순 공고", bar: "#F3F5F8" },
  { id: "a", name: "A. 지금 바로취업 고도화", fit: "지금 구조를 유지하고 다듬기", point: "검색 · 서비스 여섯 · 다음 할 일 · 맞춤 공고 5건(추천 · 집 근처 · 시간제 · 공공 일자리) · 지원금 · 자격증 · 상담", list: "탭 넷 · 검색 · 자격 필요 꼬리표 · 거르기(근무시간 더함) · 전체 중 조건에 맞는 건수 · 지도(검색 막대 · 알약이 뜨는 화면 가득 지도)", map: "화면 가득 지도 · 위에 목록 단추와 검색 막대 · 그 아래 떠 있는 알약(묶음 · 지역 · 직종 · 근무시간 · 근무 형태) · 아래 판에 공고 줄", bar: "#FFFFFF" },
  { id: "b", name: "B. 고워크 형식", fit: "카드를 쌓는 홈, 교육포인트가 맨 위", point: "내 교육포인트 · 끌 수 있는 이력서 권유 · 오늘의 추천(맞춤 공고 2건) · 자격증 쿠폰까지 막대(쓰는 곳) · 출석 · 미션 한 카드(누르면 바로 하고 숫자가 오름) · 집 근처 공고 카드", list: "내 조건 카드 · 한 판에서 조건 바꾸기 · 정렬 나눔 단추 · 큰 카드 · 지도(내 조건 막대, 판에 큰 카드)", map: "위에 내 조건 막대 · 지도 · 아래 판에 목록과 같은 큰 카드", bar: "#F3F5F8" },
  { id: "c", name: "C. 당근 형식", fit: "홈이 우리 동네 소식판", point: "동네 이름(내 동네 범위) · 오늘 우리 동네 새 공고 · 요양보호 새 공고 카드와 알림 받기 · 최근 본 공고와 비슷해요 / 걸어서 갈 수 있는 공고 · 내 교육포인트 · 키워드 알림 · 지도 단추", list: "동네 이름 · 직종 그림 · 바로 켜는 시간 칩 · 가까운 순 피드 · 당근 동네지도 같은 지도", map: "당근 동네지도처럼: 동네 이름 · 검색 · 시간 칩 · 지도 위 목록 단추 · 아래 판에 직종 그림과 가까운 순 공고", bar: "#FFFFFF" },
];

/** 네 안 나란히 보기. 휴대폰에서 열면 틀 대신 눌러 들어가는 목록. */
export function Compare() {
  const [who, setWho] = useState<"member" | "new">("member");
  const [screen, setScreen] = useState<"home" | "jobs" | "map">("home");
  const [run, setRun] = useState(0);
  const char = useCharStyle();
  return (
    <div className="min-h-dvh bg-slate-100 px-4.5 py-8">
      <div className="mx-auto flex max-w-[1696px] flex-wrap items-center justify-between gap-4">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">앱 시안</h1>
        <div className="flex flex-wrap gap-2">
          {([["home", "홈"], ["jobs", "공고 목록"], ["map", "지도"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={screen === id}
              onClick={() => setScreen(id)}
              className={cn("h-11 rounded-full px-5 text-body-3 font-semibold", screen === id ? "bg-slate-800 text-white" : "bg-white text-slate-700")}
            >
              {label}
            </button>
          ))}
          <span aria-hidden className="mx-1 hidden h-6 w-px self-center bg-slate-300 sm:block" />
          {([["member", "준비 중인 회원"], ["new", "처음 온 사람"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={who === id}
              onClick={() => setWho(id)}
              className={cn("h-11 rounded-full px-5 text-body-3 font-semibold", who === id ? "bg-slate-800 text-white" : "bg-white text-slate-700")}
            >
              {label}
            </button>
          ))}
          {/* 캐릭터 그림체(12/3): 세 틀 안 시안의 캐릭터를 한꺼번에 3D · 2D 로. 틀을 다시 불러오지 않아도 바로 바뀐다 */}
          <span aria-hidden className="mx-1 hidden h-6 w-px self-center bg-slate-300 sm:block" />
          {([["3d", "캐릭터 3D"], ["2d", "캐릭터 2D"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={char === id}
              onClick={() => setCharStyle(id)}
              className={cn("h-11 rounded-full px-5 text-body-3 font-semibold", char === id ? "bg-slate-800 text-white" : "bg-white text-slate-700")}
            >
              {label}
            </button>
          ))}
          <button type="button" onClick={() => setRun((n) => n + 1)} className="hidden h-11 items-center gap-1.5 rounded-full bg-white px-5 text-body-3 font-semibold text-slate-700 lg:flex">
            <RotateCcw className="size-4" aria-hidden />
            모두 처음으로
          </button>
        </div>
      </div>

      <ul className="mx-auto mt-6 grid gap-4 lg:flex lg:w-fit lg:max-w-full lg:gap-6 lg:overflow-x-auto lg:pb-4">
        {VARIANTS.map((v) => {
          const href = zzUrl(v.id, who === "new", screen === "home" ? undefined : screen === "map" ? { m: "map" } : {});
          return (
            <li key={v.id} className="flex shrink-0 flex-col items-center gap-4">
              <Link href={href} className="flex w-full items-center justify-between gap-3 rounded-card bg-white p-5 lg:max-w-[406px] lg:rounded-none lg:bg-transparent lg:p-0">
                <span className="min-w-0">
                  <span className="text-title-3 font-semibold text-slate-900">{v.name}</span>
                  <span className="mt-1 block text-body-2 font-semibold text-slate-700">{v.fit}</span>
                  <span className="mt-1 block text-body-3 font-medium break-keep text-slate-600">{screen === "home" ? v.point : screen === "map" ? v.map : v.list}</span>
                </span>
                <ChevronRight className="size-6 shrink-0 text-slate-500 lg:hidden" aria-hidden />
              </Link>
              {/* 설명 줄 수가 달라도 세 틀이 같은 높이에서 시작하게 틀을 칸 맨 아래에 붙인다(12/3, A 만 위로 올라가 있었다) */}
              <div className="mt-auto hidden h-[860px] w-[406px] flex-col overflow-hidden rounded-[2.75rem] border-8 border-slate-900 lg:flex" style={{ backgroundColor: screen === "home" ? v.bar : "#FFFFFF" }}>
                <div aria-hidden className="flex h-11 shrink-0 items-end justify-between px-8 pb-1 text-body-3 font-semibold text-slate-900">
                  <span>9:41</span>
                  <span className="h-3 w-6 rounded-sm border-2 border-slate-900 bg-slate-500" />
                </div>
                <iframe key={`${screen}-${who}-${run}`} src={href} title={v.name} className="min-h-0 w-full flex-1 border-0 bg-white" />
              </div>
            </li>
          );
        })}
      </ul>

      {/* 시안별 캐릭터 정리(12/3): 세 시안의 3D · 2D 캐릭터와 놓인 자리를 한 장으로. 그림 자체에 제목이 있어 따로 머리글을 달지 않는다 */}
      <div className="mx-auto mt-10 max-w-[1320px]">
        <Image
          src="/zz-home/characters.webp"
          alt="시안별 캐릭터. A 바로취업 새(3D)와 평면 오리(2D, 둘 다 출석한 날만큼 알에서 다섯 단계로 자람), B 새싹 화분(3D · 2D, 출석한 날만큼 다섯 단계로 자람), C 다람쥐(3D · 2D)와 각 시안에서 놓인 자리"
          width={3200}
          height={2337}
          sizes="(min-width: 1360px) 1320px, 100vw"
          className="h-auto w-full rounded-card"
        />
      </div>
    </div>
  );
}
