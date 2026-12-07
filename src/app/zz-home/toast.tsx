"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Heart, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { askLogin, isGuest } from "./guest";

/*
  시안의 포인트 적립 흉내. 출석 · 찜으로 쌓인 포인트와 찜한 공고를 sessionStorage 에 두어
  A · B · C 어느 화면에서든 같은 값을 보고, 쌓일 때마다 "N포인트 적립되었습니다" 알림을 띄운다.
  브라우저 탭을 닫으면 처음으로 돌아간다(다음 테스트 참가자에게 남지 않게).
  금액은 예시다. 출석 300P 만 포인트 설계안에 있고, 찜 100P · 지원 500P 는 설계안에 없다(설계안은 찜 · 지원을 주간 미션으로만 센다).
*/
export const CHECK_IN = 300;
export const SAVE = 100;
export const APPLY = 500;

export type Earned = { point: number; reason: string };

const KEY = { earned: "zz-earned", checkIn: "zz-checkin", saved: "zz-saved", paid: "zz-saved-paid", applied: "zz-applied", week: "zz-week-done" };
const CHANGE = "zz-points-change";
const EARN = "zz-earn";

export function read(k: string) {
  try {
    return sessionStorage.getItem(k);
  } catch {
    return null;
  }
}
export function write(k: string, v: string) {
  try {
    sessionStorage.setItem(k, v);
  } catch {}
  window.dispatchEvent(new Event(CHANGE));
}
export const subscribe = (fn: () => void) => {
  window.addEventListener(CHANGE, fn);
  return () => window.removeEventListener(CHANGE, fn);
};
const savedList = () => (read(KEY.saved) ?? "").split(",").filter(Boolean);

/** 이 시안에서 쌓은 내역(새것이 앞). 확정안 마이 · 교육포인트 내역이 쓴다. */
export const EARN_LOG = "zz-earned-log";
function earn(point: number, reason: string) {
  write(KEY.earned, String(Number(read(KEY.earned) ?? 0) + point));
  write(EARN_LOG, JSON.stringify([{ point, reason }, ...JSON.parse(read(EARN_LOG) ?? "[]")]));
  window.dispatchEvent(new CustomEvent<Earned>(EARN, { detail: { point, reason } }));
}

/** 이 시안에서 새로 쌓인 포인트(예시 잔액에 더해 보여 준다). */
export const useEarned = () => useSyncExternalStore(subscribe, () => Number(read(KEY.earned) ?? 0), () => 0);
export const useCheckedIn = () => useSyncExternalStore(subscribe, () => read(KEY.checkIn) === "1", () => false);
export function checkIn() {
  if (read(KEY.checkIn) === "1") return;
  write(KEY.checkIn, "1");
  earn(CHECK_IN, "오늘 출석");
}

/**
 * 확정안 다음 할 일(12/7 "누르면 완료되고 오리 자라는 것도 보이게"): 마친 단계 수. 단계는 차례대로 마친다.
 * 오리가 자라는 걸 여러 번 볼 수 있게 처음엔 첫 단계(희망 조건 적기)만 마친 회원으로 둔다. A 는 예시 값(STEPS) 그대로
 */
const STEPS_DONE = "zz-steps-done";
const STEPS_START = 1;
export const useStepsDone = () => useSyncExternalStore(subscribe, () => Number(read(STEPS_DONE) ?? STEPS_START), () => STEPS_START);
export function completeStep(total: number) {
  const done = Number(read(STEPS_DONE) ?? STEPS_START);
  if (done < total) write(STEPS_DONE, String(done + 1));
}

/** 찜. 처음 찜할 때만 포인트(같은 공고를 껐다 켜도 다시 주지 않는다). */
// 확정안 로그인 전에는 찜이 없다(로그아웃 뒤 같은 탭에서 회원 때 찜한 별이 남아 보이지 않게)
export const useSaved = (jobId: string) => useSyncExternalStore(subscribe, () => !isGuest() && savedList().includes(jobId), () => false);
export function toggleSave(jobId: string) {
  if (askLogin("save")) return; // 확정안 로그인 전: 찜 대신 로그인 시트
  const list = savedList();
  const on = !list.includes(jobId);
  write(KEY.saved, (on ? [...list, jobId] : list.filter((id) => id !== jobId)).join(","));
  const paid = (read(KEY.paid) ?? "").split(",");
  if (on && !paid.includes(jobId)) {
    write(KEY.paid, [...paid, jobId].join(","));
    earn(SAVE, "공고 찜");
  }
}

/** 지원. 공고마다 한 번만 포인트. */
/** 찜 · 지원한 공고 번호 목록(확정안 마이 · 찜 · 지원). */
export const useSavedIds = () => useSyncExternalStore(subscribe, () => read(KEY.saved) ?? "", () => "");
export const useAppliedIds = () => useSyncExternalStore(subscribe, () => read(KEY.applied) ?? "", () => "");
export const useViewedIds = () => useSyncExternalStore(subscribe, () => read("zz-viewed") ?? "", () => "");

export const useApplied = (jobId: string) =>
  useSyncExternalStore(subscribe, () => (read(KEY.applied) ?? "").split(",").includes(jobId), () => false);
export function apply(jobId: string) {
  if (askLogin("apply")) return;
  const list = (read(KEY.applied) ?? "").split(",").filter(Boolean);
  if (list.includes(jobId)) return;
  write(KEY.applied, [...list, jobId].join(","));
  earn(APPLY, "공고 지원");
}

/** 본 공고(최근 10개). B 상세 · C 상세를 열면 남긴다. B "이번 주 미션"의 공고 보기와 C "최근 본 공고와 비슷해요"가 쓴다. */
const VIEW_KEY = "zz-viewed";
const listOf = (k: string) => (read(k) ?? "").split(",").filter(Boolean);
export function RememberView({ id }: { id: string }) {
  useEffect(() => {
    write(VIEW_KEY, [...listOf(VIEW_KEY).filter((x) => x !== id), id].slice(-10).join(","));
  }, [id]);
  return null;
}
export const useLastViewed = () => useSyncExternalStore(subscribe, () => listOf(VIEW_KEY).at(-1) ?? "", () => "");

/** B 이번 주 미션: 이 시안에서 본 · 찜한 · 지원한 공고 수. */
export function useWeekCounts() {
  const views = useSyncExternalStore(subscribe, () => listOf(VIEW_KEY).length, () => 0);
  const saves = useSyncExternalStore(subscribe, () => savedList().length, () => 0);
  const applies = useSyncExternalStore(subscribe, () => listOf(KEY.applied).length, () => 0);
  return { views, saves, applies };
}
/** 이번 주 미션을 모두 채우면 한 번만 포인트(설계안: 주간 미션 1,000P). */
export const MISSION = 1_000;
export function completeWeek() {
  if (read(KEY.week) === "1") return;
  write(KEY.week, "1");
  earn(MISSION, "이번 주 미션 달성");
}

/** A · C 공고 줄의 별(찜) 단추. heart 면 C 피드의 테두리 없는 하트(당근 모양). 실제 찜 저장은 하지 않는 시안용. */
export function SaveStar({ jobId, heart = false, className }: { jobId: string; heart?: boolean; className?: string }) {
  const on = useSaved(jobId);
  if (heart)
    return (
      <button type="button" onClick={() => toggleSave(jobId)} aria-label={on ? "찜 취소" : "찜하기"} aria-pressed={on} className={cn("flex size-11 items-center justify-center", className)}>
        <Heart className={cn("size-6", on ? "zz-pop fill-baro-blue text-baro-blue" : "text-slate-400")} aria-hidden />
      </button>
    );
  return (
    <button
      type="button"
      onClick={() => toggleSave(jobId)}
      aria-label={on ? "찜 취소" : "찜하기"}
      aria-pressed={on}
      className={cn(
        "flex size-11 items-center justify-center rounded-full",
        className,
      )}
    >
      <span className={cn("flex size-8 items-center justify-center rounded-full border", on ? "border-baro-blue-100 bg-baro-blue-50 text-baro-blue" : "border-border bg-white text-slate-400")}>
        <Star className={cn("size-[18px]", on && "zz-pop fill-current")} aria-hidden />
      </span>
    </button>
  );
}

/**
 * "N포인트 적립되었습니다" 알림. 아래 탭 바로 위에 떠올랐다가 2.6초 뒤 사라진다.
 * layout 에 하나만 두고, 어디서 쌓이든(출석 · 찜) 이벤트로 받아 띄운다.
 * 화면 읽기 프로그램이 읽도록 role="status" 자리는 늘 두고, 안의 글만 바꾼다.
 */
export function PointToastHost() {
  const [shown, setShown] = useState<(Earned & { n: number }) | null>(null);

  useEffect(() => {
    let n = 0;
    const on = (e: Event) => setShown({ ...(e as CustomEvent<Earned>).detail, n: ++n });
    window.addEventListener(EARN, on);
    return () => window.removeEventListener(EARN, on);
  }, []);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), 2600);
    return () => clearTimeout(t);
  }, [shown]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--zz-toast-bottom,5.25rem)+env(safe-area-inset-bottom))] z-50 flex justify-center px-5">
      {shown && (
        <p key={shown.n} className="zz-toast flex w-full max-w-md items-center gap-3 rounded-2xl bg-slate-900/95 px-4 py-3.5 shadow-lg">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-baro-blue text-body-2 font-semibold text-white">
            P
          </span>
          <span className="min-w-0">
            <span className="block text-body-3 text-slate-300">{shown.reason}</span>
            <span className="block text-body-1 font-semibold text-white">{shown.point.toLocaleString("ko-KR")} 교육포인트 적립되었습니다</span>
          </span>
        </p>
      )}
    </div>
  );
}
