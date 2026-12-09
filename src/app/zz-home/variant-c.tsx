"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Bell, CalendarCheck, ChevronDown, ChevronRight, Map as MapIcon, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { POINTS, STREAK } from "./activity";
import { KeywordAsk, KeywordSheet, RangeSheet, similarTo, useRange } from "./c-extras";
import { categoryLabel, zzUrl } from "./categories";
import { useCharStyle } from "./char-style";
import type { Row } from "./data";
import { SheetFrame } from "./motion";
import { ageText, CategoryIcon, FeedRow, Sheet, TabBar } from "./parts";
import { checkIn, useCheckedIn, useEarned, useLastViewed } from "./toast";

/** 시안 회원의 희망 직종(data.ts 의 WISH 와 같다). */
const WISH_JOB = "care_worker";

/**
 * C. 당근 형식 홈 = 우리 동네 소식판(12/2 사용자: 일자리 찾기는 그대로, 홈을 바꿔 두 화면이 달라 보이게).
 * 끝없는 피드는 일자리 화면 몫이고, 홈은 묶음 몇 개를 보여 주고 "모두 보기"로 일자리 화면에 넘긴다.
 * 머리 = 동네 이름 ▾(회원은 내 동네 범위) · 출석 · 돋보기 · 알림(회원은 키워드 알림).
 * 묶음 = ① 오늘 우리 동네 새 공고(촘촘한 줄 셋) ② 희망 직종 새 공고(회원 · 요양보호, 옆으로 넘기는 카드 + 알림 받기) / 처음 온 사람은 공공 일자리
 *        ③ 최근 본 공고와 비슷해요(상세를 본 뒤) / 아니면 걸어서 갈 수 있는 공고(1km 안) ④ 내 포인트 한 줄 ⑤ 우리 동네 공고 모두 보기.
 * 오른쪽 아래 떠 있는 "지도" 단추(당근의 글쓰기 자리)는 공고 지도로 간다.
 */
export function VariantC({ isNew, jobs, city, districts }: { isNew: boolean; jobs: Row[]; city: string; districts: string[] }) {
  const [district, setDistrict] = useState<string | null>(isNew ? null : districts[0]);
  const [sheet, setSheet] = useState<"town" | "range" | "keyword" | null>(null);
  const checked = useCheckedIn();
  const earned = useEarned();
  const [stamp, setStamp] = useState(false);
  const char = useCharStyle();

  const range = useRange();
  // 회원은 집에서 고른 범위 안(당근의 내 동네 범위), 처음 온 사람은 고른 구.
  const inTown = isNew ? (district ? jobs.filter((j) => j.district === district) : jobs) : jobs.filter((j) => j.km <= range);
  const lastViewed = useLastViewed();
  const similar = similarTo(jobs.find((j) => j.id === lastViewed), inTown);
  const seen = similar.length > 1 ? jobs.find((j) => j.id === lastViewed) : undefined;
  // 새로 올라온 순(같은 날이면 가까운 순)
  const newest = [...inTown].sort((a, b) => a.age - b.age || a.km - b.km);
  const today = inTown.filter((r) => r.age === 0).length;
  const second = isNew ? newest.filter((r) => r.isPublic) : newest.filter((r) => r.category === WISH_JOB);
  const walk = inTown.filter((r) => r.km <= 1).sort((a, b) => a.km - b.km);
  const town = district ?? `${city} 전체`;
  const d = { d: district ?? "all" };

  return (
    <div className="mx-auto max-w-xl bg-white">
      <header className="sticky top-0 z-30 border-b border-border bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between pr-2 pl-5">
          <button type="button" onClick={() => setSheet(isNew ? "town" : "range")} className="flex h-15 items-center gap-1 text-title-2 font-bold tracking-[-0.02em] text-slate-900">
            {town}
            <ChevronDown className="size-6 text-slate-700" aria-hidden />
          </button>
          <div className="flex items-center">
            {/* 출석: B 처럼 홈에 카드로 두지 않고, 머리의 작은 단추 → 도장판(아래에서 올라오는 판). */}
            {!isNew && (
              <button
                type="button"
                onClick={() => setStamp(true)}
                className="relative mr-1 flex h-10 items-center gap-1 rounded-full bg-baro-field pr-3.5 pl-3 text-body-2 font-semibold text-slate-800"
              >
                <CalendarCheck className={cn("size-5", checked ? "text-baro-blue" : "text-slate-700")} aria-hidden />
                출석
                {!checked && <span aria-label="오늘 아직 안 함" className="absolute top-1 right-1 size-2 rounded-full bg-baro-blue" />}
              </button>
            )}
            <Link href={zzUrl("c", isNew, d)} aria-label="검색" className="flex size-12 items-center justify-center text-slate-800">
              <Search className="size-6" aria-hidden />
            </Link>
            {isNew ? (
              <Link href="/login" aria-label="알림" className="flex size-12 items-center justify-center text-slate-800">
                <Bell className="size-6" aria-hidden />
              </Link>
            ) : (
              <button type="button" onClick={() => setSheet("keyword")} aria-label="키워드 알림" className="flex size-12 items-center justify-center text-slate-800">
                <Bell className="size-6" aria-hidden />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ① 오늘 우리 동네 새 공고: 촘촘한 줄 셋 */}
      <section aria-labelledby="c-today" className="pt-6 pb-4">
        {/* 다람쥐 캐릭터 시안(12/3): 피드 맨 위 옅은 살구색 안내 띠 하나에만, 다람쥐가 오른쪽 끝에 걸친다. 누르면 출석 도장판. 공고 목록에는 넣지 않는다.
            도토리를 모으는 다람쥐 = 교육포인트를 차곡차곡. 3D = 무광 2.5D, 2D = 평면(char-style.tsx 토글). 평면 오리는 A 의 2D 로 옮겼다 */}
        {!isNew && (
          <button
            type="button"
            onClick={() => setStamp(true)}
            className="relative mx-5 mb-5 block min-h-22 w-[calc(100%-2.5rem)] overflow-hidden rounded-2xl bg-[#FFF4E8] py-4 pr-26 pl-4.5 text-left"
          >
            <span className="block text-body-1 font-semibold text-slate-900">{checked ? "오늘 출석 도장 찍었어요" : "오늘 출석 도장 아직이에요"}</span>
            <span className="mt-0.5 block text-body-2 text-slate-600">{checked ? "누르면 이번 주 도장판을 봐요" : "누르면 도장판이 열려요"}</span>
            <Image key={char} src={char === "3d" ? "/zz-home/char-squirrel3d.png" : "/zz-home/char-squirrel2d.png"} alt="" width={384} height={384} className="zz-swap pointer-events-none absolute right-1 -bottom-3 size-24" />
          </button>
        )}
        <Head
          id="c-today"
          title={today ? "오늘 우리 동네 새 공고" : "우리 동네 새 공고"}
          sub={isNew ? town : `집에서 ${range}km 안`}
          more={today ? `${today}건 모두 보기` : "모두 보기"}
          href={zzUrl("c", isNew, { ...d, s: "new" })}
        />
        {newest.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-body-1 font-semibold break-keep text-slate-900">{isNew ? `${town}에는` : `집에서 ${range}km 안에는`} 공고가 없어요</p>
            <button
              type="button"
              onClick={isNew ? () => setDistrict(null) : () => setSheet("range")}
              className="mt-5 h-14 rounded-xl bg-baro-blue px-7 text-body-1 font-semibold text-white"
            >
              {isNew ? `${city} 전체에서 보기` : "범위 넓히기"}
            </button>
          </div>
        ) : (
          <ul key={`${district}-${range}`} className="zz-swap mt-1 px-5">
            {newest.slice(0, 3).map((job, i) => (
              <li key={job.id} className={cn(i > 0 && "border-t border-border")}>
                <FeedRow job={job} town={district} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ② 희망 직종 새 공고(회원) · 공공 일자리(처음 온 사람): 옆으로 넘기는 카드 */}
      {second.length > 0 && (
        <section aria-labelledby="c-second" className="border-t-8 border-slate-100 pt-6 pb-6">
          <Head
            id="c-second"
            title={isNew ? "공공 일자리" : `${categoryLabel(WISH_JOB)} 새 공고`}
            sub={isNew ? "구청 · 공공기관에서 뽑아요" : "희망 직종"}
            more="모두 보기"
            href={zzUrl("c", isNew, isNew ? { ...d, p: "1" } : { ...d, c: WISH_JOB })}
          />
          <Cards rows={second.slice(0, 10)} town={district} />
          {!isNew && (
            <div className="px-5">
              <KeywordAsk kw={categoryLabel(WISH_JOB)} />
            </div>
          )}
        </section>
      )}

      {/* ③ 최근 본 공고와 비슷해요(상세를 본 뒤) / 걸어서 갈 수 있는 공고 */}
      {seen ? (
        <section aria-labelledby="c-third" className="border-t-8 border-slate-100 pt-6 pb-6">
          <Head id="c-third" title="최근 본 공고와 비슷해요" sub={seen.title} />
          <Cards rows={similar} town={district} />
        </section>
      ) : (
        !isNew &&
        walk.length > 1 && (
          <section aria-labelledby="c-third" className="border-t-8 border-slate-100 pt-6 pb-6">
            <Head id="c-third" title="걸어서 갈 수 있는 공고" sub="집에서 1km 안" more="모두 보기" href={zzUrl("c", isNew, { ...d, s: "near" })} />
            <Cards rows={walk.slice(0, 10)} town={district} />
          </section>
        )
      )}

      {/* 아래 여백: 떠 있는 "지도" 단추가 마지막 단추를 가리지 않게 */}
      <div className="border-t-8 border-slate-100 px-5 pt-6 pb-24">
        {/* ④ 내 포인트 한 줄. 숫자를 이름 바로 옆에(오른쪽 끝은 떠 있는 "지도" 단추 자리).
            눌러서 가는 곳이 없어(쓰는 곳은 B 에만) 회색 카드 대신 바탕 없는 글 한 줄로, 눌릴 것처럼 보이지 않게(12/3). */}
        {!isNew && (
          <p className="mb-5 flex items-center gap-3">
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-800 text-body-2 font-semibold text-white">
              P
            </span>
            <span className="text-body-1 font-medium text-slate-900">내 교육포인트</span>
            <span className="text-title-3 font-semibold text-slate-900">{(POINTS + earned).toLocaleString("ko-KR")}P</span>
          </p>
        )}
        {/* ⑤ 끝없는 피드는 일자리 화면에서 */}
        <Link href={zzUrl("c", isNew, d)} className="flex h-14 items-center justify-center gap-1 rounded-xl border border-slate-300 text-body-1 font-medium text-slate-800">
          우리 동네 공고 모두 보기
          <ChevronRight className="size-5" aria-hidden />
        </Link>
      </div>

      {/* 당근의 "+ 글쓰기" 자리: 구직자에게는 공고 지도 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl justify-end px-5">
        <Link
          href={zzUrl("c", isNew, { ...d, m: "map" })}
          className="pointer-events-auto flex h-13 items-center gap-1.5 rounded-full bg-slate-800 px-5 text-body-1 font-semibold text-white shadow-lg"
        >
          <MapIcon className="size-5" aria-hidden />
          지도
        </Link>
      </div>
      <TabBar v="c" isNew={isNew} />
      {stamp && <StampSheet checked={checked} onClose={() => setStamp(false)} />}
      {sheet === "town" && (
        <Sheet
          title="어느 동네 공고를 볼까요?"
          options={[null, ...districts].map((d) => ({ id: d ?? "all", label: d ? `${city} ${d}` : `${city} 전체`, count: (d ? jobs.filter((j) => j.district === d) : jobs).length }))}
          value={district ?? "all"}
          onPick={(id) => setDistrict(id === "all" ? null : id)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "range" && <RangeSheet jobs={jobs} onClose={() => setSheet(null)} />}
      {sheet === "keyword" && <KeywordSheet rows={inTown} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** 묶음 머리: 제목(+ 작은 설명)과 오른쪽 "모두 보기". */
function Head({ id, title, sub, more, href }: { id: string; title: string; sub?: string; more?: string; href?: string }) {
  return (
    <div className="flex items-end justify-between gap-3 px-5">
      <div className="min-w-0">
        <h2 id={id} className="text-title-3 font-semibold tracking-[-0.02em] text-slate-900">
          {title}
        </h2>
        {sub && <p className="mt-1 truncate text-body-2 text-slate-600">{sub}</p>}
      </div>
      {more && href && (
        <Link href={href} className="-mb-2.5 flex h-11 shrink-0 items-center gap-0.5 text-body-2 font-medium whitespace-nowrap text-slate-700">
          {more}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}

const WEEK = ["월", "화", "수", "목", "금", "토", "일"];

/** C 안의 출석 도장판. 네모 칸에 날짜, 출석한 날은 둥근 도장. 출석하면 판을 닫고 알림이 뜬다. */
function StampSheet({ checked, onClose }: { checked: boolean; onClose: () => void }) {
  const days = STREAK + (checked ? 1 : 0);
  return (
    <SheetFrame label="출석 도장" onClose={onClose} closeButton={false} className="px-5 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
      <>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-title-3 font-semibold text-slate-900">출석 도장</h2>
            <p className="mt-1 text-body-2 text-slate-600">이번 주 {days}일째 · 날마다 와서 도장을 모아요</p>
          </div>
          <button type="button" onClick={close} aria-label="닫기" className="-mt-2 -mr-2 flex size-11 items-center justify-center text-slate-600">
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <ol className="mt-5 grid grid-cols-7 gap-1.5">
          {WEEK.map((d, i) => {
            const on = i < days;
            const today = i === STREAK;
            return (
              <li key={d} className={cn("flex aspect-[3/4] flex-col items-center justify-between rounded-xl border py-2", today ? "border-slate-800" : "border-border", !on && "bg-baro-field/60")}>
                <span className={cn("text-body-3", today ? "font-semibold text-slate-900" : "text-slate-600")}>{today ? "오늘" : d}</span>
                {on ? (
                  <span aria-label="출석" className="flex size-8 -rotate-12 items-center justify-center rounded-full border-2 border-baro-blue text-[11px] font-semibold text-baro-blue">
                    출석
                  </span>
                ) : (
                  <span aria-hidden className="size-8" />
                )}
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          disabled={checked}
          onClick={() => {
            checkIn();
            close();
          }}
          className="mt-6 h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-600"
        >
          {checked ? "오늘은 출석했어요" : "오늘 도장 찍기"}
        </button>
      </>
      )}
    </SheetFrame>
  );
}

/** 옆으로 넘기는 카드(당근 홈의 끼워 넣은 칸 모양). 사진이 없어 그림 칸은 4:3 으로 낮게, 급여는 자르지 않고 두 줄까지(12/3). */
function Cards({ rows, town }: { rows: Row[]; town: string | null }) {
  return (
    <ul className="scrollbar-hidden mt-4 flex gap-3 overflow-x-auto px-5">
      {rows.map((r) => (
        <li key={r.id} className="w-36 shrink-0">
          <Link href={`/zz-home/c/jobs/${r.id}`} className="block">
            <span className="flex aspect-[4/3] items-center justify-center rounded-xl bg-baro-field">
              <CategoryIcon id={r.category} className="size-12" />
            </span>
            <span className="mt-2 line-clamp-2 text-body-2 leading-[1.4] font-medium break-keep text-slate-900">{r.title}</span>
            <span className="mt-1 line-clamp-2 text-body-2 leading-[1.4] font-semibold break-keep text-slate-900">
              {r.salaryType} {r.salary}
            </span>
            <span className="block truncate text-body-3 text-slate-500">
              {[r.district !== town && r.district, `약 ${r.km}km`, ageText(r.age)].filter(Boolean).join(" · ")}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
