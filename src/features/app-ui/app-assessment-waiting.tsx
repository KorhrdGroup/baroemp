"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { AppArt, type AppArtName } from "./app-art";
import { DuckFigure } from "./app-home-duck";

/*
  앱 직업진단 기다리는 화면(확정안 assessment.tsx 찾는 중 화면, 12/9 cb9dd81).
  가운데 오리가 찾아 주는 모습 — 단계가 지날 때마다 둘레에 그림이 하나씩 떠오르고, 아래 검은 말풍선 · 파란 진행 막대(%) · 단계 체크 목록.
  실제로는 서버 응답을 기다리는 것이라 막대는 시간에 따라 천천히 차고 95% 에서 멈춘다.
  지원금 찾기도 같은 화면을 쓴다(둘레 그림만 지원금 것으로, app-support-quiz.tsx 12/11 피드백).
  응답이 오면 done 으로 100% · 모든 단계 체크 · 그림 다 뜬 모습을 1초쯤 보여 주고 넘어간다(12/10 "80%에서 바로 넘어감" 지적, 시간은 useAiAssessment holdOnDoneMs).
*/

/** 둘레 그림 네 자리(왼위 · 오위 · 왼아래 · 오아래). 그림만 바꿔 쓸 수 있다 */
const ORBIT_AT = ["left-0 top-8", "right-0 top-6", "left-1 bottom-10", "right-1 bottom-12"];

const ORBIT: { art: AppArtName; at: string }[] = [
  { art: "resume", at: "left-0 top-8" },
  { art: "assess", at: "right-0 top-6" },
  { art: "cert", at: "left-1 bottom-10" },
  { art: "briefcase", at: "right-1 bottom-12" },
];

export function AppAssessmentWaiting({
  title,
  steps,
  say,
  expectSeconds,
  done = false,
  doneSay = "다 됐어요!",
  orbitArt,
  children,
}: {
  title: string;
  /** 체크 목록(단계) */
  steps: string[];
  /** 오리 말풍선(단계마다 하나) */
  say: string[];
  expectSeconds: number;
  /** 응답이 왔음 — 100% 로 채우고 모든 단계를 체크한다 */
  done?: boolean;
  /** 끝났을 때 말풍선 */
  doneSay?: string;
  /** 둘레에 떠오를 그림 넷(차례대로). 없으면 직업진단 그림(이력서 · 진단 · 자격증 · 가방) */
  orbitArt?: AppArtName[];
  /** 단계 목록 아래에 덧붙일 것(오래 걸릴 때 안내 · 닫기 등) */
  children?: ReactNode;
}) {
  const orbit = orbitArt ? orbitArt.slice(0, ORBIT_AT.length).map((art, k) => ({ art, at: ORBIT_AT[k] })) : ORBIT;
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(
      () => setElapsed((Date.now() - started) / 1000),
      250,
    );
    return () => clearInterval(timer);
  }, []);
  // 처음엔 빠르게, 끝에 가까울수록 천천히(멈춘 것처럼 보이지 않게). 실제 완료 전에는 95% 에서 멈춘다.
  const pct = done
    ? 100
    : Math.min(
        95,
        Math.round(95 * (1 - Math.exp(-elapsed / (expectSeconds / 2.2)))),
      );
  const doneCount = done
    ? steps.length
    : Math.min(
        steps.length - 1,
        Math.floor((elapsed / expectSeconds) * steps.length),
      );
  // 둘레 그림: 시안처럼 처음엔 비어 있다가 단계가 지날 때마다 하나씩. 단계가 그림보다 적어도(질문 만들기 3단계) 막대가 차면 마지막 그림까지 나온다.
  const shown = done ? orbit.length : Math.min(orbit.length, Math.round((pct / 95) * orbit.length));

  return (
    // 작은 폰 · 큰 글씨에서 넘치면 스크롤(가운데 정렬은 안쪽 my-auto 로 — justify-center 는 넘칠 때 위가 잘림)
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-white px-8 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="my-auto flex w-full flex-col items-center py-6">
        <div className="relative size-64 [html[data-ah-big]_&]:size-52">
          <span
            aria-hidden
            className="absolute inset-6 rounded-full bg-blue-50"
          />
          {orbit.map((p, k) =>
            k < shown ? (
              <span
                key={p.art}
                aria-hidden
                className={cn(
                  "ah-grow absolute flex size-14 items-center justify-center rounded-2xl bg-white shadow-[0_4px_14px_rgba(15,23,42,0.1)]",
                  p.at,
                )}
              >
                <AppArt name={p.art} className="ah-bob size-10" />
              </span>
            ) : null,
          )}
          <DuckFigure
            stage={3}
            className="absolute bottom-5 left-[calc(50%-5.5rem)] size-44 [html[data-ah-big]_&]:size-36 [html[data-ah-big]_&]:left-[calc(50%-4.5rem)]"
          />
        </div>
        {/* 화면 읽기: 늘 있는 status 안에서 말풍선만 바뀌게(바뀔 때 한 번 읽힘). 진행률 % 는 막대가 알린다 */}
        <div role="status" className="mt-1">
          <p
            key={doneCount}
            className="ah-swap relative rounded-2xl bg-slate-900 px-4 py-2.5 text-body-1 font-semibold break-keep text-white"
          >
            <span
              aria-hidden
              className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 bg-slate-900"
            />
            {done ? doneSay : say[Math.min(doneCount, say.length - 1)]}
          </p>
        </div>
        <div className="mt-8 w-full max-w-xs">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-body-2 font-semibold break-keep text-slate-900">
              {title}
            </span>
            <span aria-hidden className="shrink-0 text-body-2 font-semibold text-baro-blue">
              {pct}%
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label={title}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span
              className="ah-bar block h-full rounded-full bg-baro-blue"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <ul className="mt-6 w-full max-w-xs space-y-3">
          {steps.map((t, k) => (
            <li
              key={t}
              className={cn(
                "flex items-center gap-3 text-body-2 break-keep transition-colors",
                k <= doneCount
                  ? "font-semibold text-slate-900"
                  : "text-slate-400",
              )}
            >
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full",
                  k < doneCount
                    ? "bg-baro-blue text-white"
                    : "border border-slate-300",
                )}
              >
                {k < doneCount && (
                  <Check className="size-3.5" strokeWidth={3} aria-hidden />
                )}
              </span>
              {t}
            </li>
          ))}
        </ul>
        {children}
      </div>
    </div>
  );
}
