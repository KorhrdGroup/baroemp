"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PULL_TRIGGER, pullAllowedPath, pullDistance, pullIntent, pullReleased } from "@/lib/app-shell/pull-refresh";
import { cn } from "@/lib/utils";

/*
  앱 "위로 당겨서 새로고침"(12/9 사용자 요청, 토스처럼). 앱에서만 쓴다((site)/layout.tsx 가 앱일 때만 둔다) — 웹은 그대로.

  모양(토스 방식): 위쪽 줄(AppTopBar)은 그대로 두고, 그 아래 내용이 끌려 내려가며 생긴 틈에 작은 회색 빙글이가 보인다.
    충분히 당겼다 놓으면 틈을 잡은 채 빙글이가 돌고, 다 받으면 틈이 부드럽게 닫힌다. 덜 당기면 그냥 닫힌다.
    내용을 transform 으로 옮기지 않고 이 틈(높이)을 늘린다 — transform 을 걸면 화면 안 고정 단추(지원하기 등)가 제자리를 잃는다.
  새로고침: router.refresh() — 서버가 그린 내용(잔액 · 공고 · 신청 상태)만 다시 받는다. 쓰던 글 · 고른 칸은 그대로 남는다(주소 다시 열기와 다르다).

  당기지 않는 때:
   - 맨 위가 아닐 때(평소 스크롤)
   - 화면 스크롤이 잠겼을 때(<html> overflow hidden — 일자리 지도 · 열린 시트) · 창(aria-modal)이 떠 있을 때
   - 글을 쓰는 중(입력 칸에 커서) · 손가락 아래에 스스로 굴러가는 칸이 내려가 있을 때 · data-no-pull 안
   - 옆으로 민 때(아이폰 밀어서 뒤로 가기 · 가로 목록)
   - 쓰던 내용이 있는 입력 화면(pullAllowedPath) — 새로고침이 실패하면 Next 가 화면을 통째로 다시 열어 글이 사라진다
   - 인터넷이 끊겼을 때 · 어느 화면이든 칸에 쓰다 만 글이 있을 때(같은 이유)
  머리 줄 겹침: 화면 머리 줄(AppScreenHeader)은 상태바 높이만큼 위로 끌어올려져(-mt) 틈의 아래쪽을 덮는다.
    당기기를 시작할 때 덮는 높이(cover)를 재서, 틈을 그만큼 더 벌리고 빙글이도 그만큼 위에 둔다.
  아이폰 맨 위 튕김 · 안드로이드 늘어남: 앱에서는 <html> overscroll-behavior-y 를 꺼서 틈과 화면이 함께 끌려 두 배로 내려가지 않게 한다.
*/

/** 새로고침하는 동안 틈 높이(px) */
const HOLD = 56;
/** 빙글이를 이만큼은 보여 준다(ms) — 빨리 끝나도 깜빡이지 않게 */
const MIN_SPIN = 600;

/** 손가락 아래에 스스로 굴러가는 칸이 있고 위로 덜 올라가 있으면(내용이 위에 더 있으면) 그 칸을 굴린다 */
function insideScrolledBox(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el instanceof HTMLElement && el.scrollTop > 0) {
      const oy = getComputedStyle(el).overflowY;
      if (oy === "auto" || oy === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

/** 이 화면에서 글자를 친 입력 칸(화면을 옮기면 비운다) */
const typed = new Set<HTMLInputElement | HTMLTextAreaElement>();

function canStart(target: EventTarget | null): boolean {
  if (window.scrollY > 0) return false;
  if (!pullAllowedPath(location.pathname) || navigator.onLine === false) return false;
  const html = document.documentElement;
  if (html.style.overflow === "hidden" || getComputedStyle(document.body).overflow === "hidden") return false;
  if (document.querySelector('[aria-modal="true"]')) return false;
  const active = document.activeElement;
  if (active instanceof HTMLElement && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))) return false;
  if (target instanceof Element && target.closest("[data-no-pull]")) return false;
  // 어느 화면이든 이 화면에서 쓴 칸에 글이 남아 있으면 당기지 않는다 — 실패 때 화면이 통째로 다시 열려 사라지지 않게(포인트 인증번호 등).
  // (React 가 쥐는 칸은 defaultValue 도 따라 바뀌어 "처음 값과 비교"로는 못 잡는다 — 그래서 실제로 친 칸을 기억해 둔다, 12/9 리뷰)
  for (const el of typed) {
    if (!el.isConnected) typed.delete(el);
    else if (el.value.trim() !== "") return false;
  }
  return !insideScrolledBox(target);
}

export function AppPullRefresh() {
  const router = useRouter();
  const pathname = usePathname();

  // 글자를 친 칸을 기억한다(체크 · 고르기 칸은 빼고 글 칸만). 화면을 옮기면 비운다
  useEffect(() => {
    typed.clear();
  }, [pathname]);
  useEffect(() => {
    const onInput = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLTextAreaElement) typed.add(t);
      else if (t instanceof HTMLInputElement && /^(text|tel|email|number|url|password|)$/.test(t.type)) typed.add(t); // 검색칸(type=search)은 기억하지 않는다
    };
    // 보낸 칸(검색 · 제출)은 내용이 주소나 서버에 이미 갔으니 잊는다 — 검색 뒤에도 당겨서 새로고침이 되게
    const onSubmit = (e: Event) => {
      const f = e.target;
      if (!(f instanceof HTMLFormElement)) return;
      for (const el of typed) if (f.contains(el)) typed.delete(el);
    };
    document.addEventListener("input", onInput, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, []);
  const [pending, startTransition] = useTransition();
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const spinningRef = useRef(false);
  const startedAt = useRef(0);
  const gapRef = useRef<HTMLDivElement>(null);
  // 틈 아래쪽을 덮는 머리 줄 높이(px)와 틈 바탕색(아래 내용 바탕과 같게) — 당기기를 시작할 때 잰다
  const [cover, setCover] = useState(0);
  const [tone, setTone] = useState<string | undefined>(undefined);
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduceMotion(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // 앱에서는 맨 위 튕김 · 늘어남을 끈다(틈과 함께 두 배로 끌려 내려가지 않게)
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = "none";
    return () => {
      html.style.overscrollBehaviorY = prev;
    };
  }, []);

  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    let mode: "pull" | null = null;
    let dist = 0;

    const reset = () => {
      start = null;
      mode = null;
      dist = 0;
      setDragging(false);
      setPull(0);
    };
    /**
     * 틈 바로 아래 내용이 틈을 얼마나 덮는지 · 그 바탕색.
     * 덮는 것 = 위로 끌어올려진 고정 머리 줄(sticky, -mt) 만 센다 — 숨은 장식(display:none · 크기 0) 위치가 섞여 틈이 지나치게 벌어지지 않게(12/9 리뷰).
     * 바탕색 = 틈 바로 밑(가운데)에 실제로 보이는 요소에서 위로 올라가며 처음 나오는 바탕색 — 흰 머리 줄 화면에서 회색 띠가 보이지 않게.
     */
    const measure = () => {
      const gap = gapRef.current;
      const main = document.querySelector("main");
      if (!gap || !main) return;
      const bottom = gap.getBoundingClientRect().bottom;
      let over = 0;
      // 머리 줄은 화면 앞쪽에 있다 — 앞 300개만 본다(긴 목록 전체를 돌지 않게). 고정 단추 등 다른 자리 요소가 섞여도 건너뛴다
      const els = main.querySelectorAll("*");
      for (let i = 0; i < Math.min(els.length, 300); i++) {
        const el = els[i];
        if (!(el instanceof HTMLElement)) continue;
        const r = el.getBoundingClientRect();
        if (r.top >= bottom || r.height <= 0 || r.width <= 0) continue;
        if (getComputedStyle(el).position !== "sticky") continue;
        over = Math.max(over, bottom - r.top);
      }
      setCover(Math.max(0, Math.round(over)));
      let bg = "";
      let el: Element | null = document.elementFromPoint(window.innerWidth / 2, Math.min(window.innerHeight - 1, bottom + 1));
      while (el && el !== document.documentElement) {
        const c = getComputedStyle(el).backgroundColor;
        if (c && c !== "transparent" && c !== "rgba(0, 0, 0, 0)") {
          bg = c;
          break;
        }
        el = el.parentElement;
      }
      setTone(bg || undefined);
    };
    const onStart = (e: TouchEvent) => {
      // 당기는 중에 손가락이 하나 더 닿으면 당기기를 그만둔다(틈이 열린 채 남지 않게)
      if (start && e.touches.length !== 1) {
        reset();
        return;
      }
      if (spinningRef.current || e.touches.length !== 1 || !canStart(e.target)) {
        start = null;
        return;
      }
      measure();
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      mode = null;
      dist = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1) {
        reset();
        return;
      }
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!mode) {
        const intent = pullIntent(dx, dy);
        if (intent === null) return;
        if (intent === "cancel" || window.scrollY > 0) {
          start = null;
          return;
        }
        mode = "pull";
        setDragging(true);
      }
      // 당기는 동안은 화면이 함께 튕기지 않게(아이폰 맨 위 튕김) 이 손가락 움직임을 가져온다
      if (e.cancelable) e.preventDefault();
      dist = pullDistance(dy);
      setPull(dist);
    };
    const onEnd = (e: TouchEvent) => {
      if (!start || mode !== "pull") {
        start = null;
        return;
      }
      // 손가락이 아직 남아 있으면 새로고침하지 않는다
      if (e.touches.length > 0) {
        reset();
        return;
      }
      const go = pullReleased(dist) && navigator.onLine !== false;
      reset();
      if (!go) return;
      spinningRef.current = true;
      startedAt.current = Date.now();
      setSpinning(true);
      startTransition(() => router.refresh());
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", reset);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", reset);
    };
  }, [router]);

  // 다 받으면(전환이 끝나면) 조금 더 돌린 뒤 틈을 닫는다
  useEffect(() => {
    if (!spinning || pending) return;
    const wait = Math.max(0, MIN_SPIN - (Date.now() - startedAt.current));
    const t = setTimeout(() => {
      spinningRef.current = false;
      setSpinning(false);
    }, wait);
    return () => clearTimeout(t);
  }, [spinning, pending]);

  const raw = spinning ? HOLD : pull;
  // 덮이는 만큼 더 벌린다(처음 24px 동안 천천히 붙여 시작할 때 덜컥하지 않게)
  const height = raw > 0 ? raw + cover * Math.min(1, raw / 24) : 0;
  const ready = pull >= PULL_TRIGGER;
  return (
    <>
      {/* 화면 읽기 프로그램용: 늘 있는 안내 칸의 글자만 바꾼다 */}
      <span role="status" className="sr-only">
        {spinning ? "새로고침하는 중" : ""}
      </span>
      <div
        ref={gapRef}
        aria-hidden
        className={cn("relative overflow-hidden", !tone && "bg-baro-field", !dragging && "transition-[height] duration-300 ease-out motion-reduce:transition-none")}
        style={{ height, backgroundColor: tone }}
      >
        <span
          className={cn(
            "absolute left-1/2 -ml-3 block size-6 rounded-full border-[2.5px] border-slate-200 border-t-slate-500",
            spinning && "animate-spin motion-reduce:animate-none",
          )}
          style={
            spinning
              ? { bottom: cover + 16 }
              : {
                  bottom: cover + 16,
                  opacity: Math.min(1, pull / PULL_TRIGGER),
                  transform: `rotate(${pull * 4}deg) scale(${ready ? 1 : 0.85})`,
                  transition: reduceMotion ? undefined : "transform 120ms ease-out",
                }
          }
        />
      </div>
    </>
  );
}
