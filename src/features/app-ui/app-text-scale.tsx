"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { ALargeSmall } from "lucide-react";
import {
  APP_TEXT_SCALE_ATTR,
  APP_TEXT_SCALE_BIG,
  APP_TEXT_SCALE_KEY,
  APP_TEXT_SCALE_NORMAL,
  appTextBindOn,
  appTextScaleOn,
  bindTextPhrases,
} from "@/lib/app-shell/text-scale";
import { cn } from "@/lib/utils";

/*
  앱 큰 글씨 모드(확정안 my.tsx TextScaleHost · TextScaleRow, 12/7~8). 값 · 규칙은 lib/app-shell/text-scale.ts.
  - AppTextScaleHost: (site)/layout 에 앱일 때만 하나. 고른 크기를 화면 전체(<html> zoom)에 걸고, 큰 글씨일 때 낱말 묶음(nbsp)을 붙인다
  - AppTextScaleRow: 앱 마이의 "글자 크기" 한 줄(보통 · 크게)
  첫 그림은 (site)/layout 의 인라인 스크립트가 이미 키워 두어 깜빡이지 않는다. 여기서는 화면을 옮길 때(지도 들고 나기) · 값을 바꿀 때를 맡는다.
*/

const CHANGE_EVENT = "ah-text-scale-change";

function readScale(): string {
  try {
    return localStorage.getItem(APP_TEXT_SCALE_KEY) === APP_TEXT_SCALE_BIG ? APP_TEXT_SCALE_BIG : APP_TEXT_SCALE_NORMAL;
  } catch {
    return APP_TEXT_SCALE_NORMAL;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function useAppTextScale() {
  return useSyncExternalStore(subscribe, readScale, () => APP_TEXT_SCALE_NORMAL);
}

function chooseScale(value: string) {
  try {
    localStorage.setItem(APP_TEXT_SCALE_KEY, value);
  } catch {
    // 저장이 막힌 웹뷰에서는 이번 화면에서만 바뀌지 않는다(기억하지 못할 뿐)
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/*
  낱말 묶음은 React 가 이미 맡은(하이드레이션을 마친) 글만 바꾼다. 서버 HTML 이 아직 하이드레이션 전인 글을 바꾸면
  React 가 글이 다르다며 그 구역을 새로 그린다(Next 문서 preventing-flash-before-hydration). 그래서 글 토막(또는 글 하나뿐인 부모)에
  React 표시(__reactFiber$…)가 붙은 것만 고친다 — 카카오맵 등 React 밖에서 넣은 글도 이 덕에 건드리지 않는다.
  입력칸 · 편집 칸 · 스크립트 안 글은 고치지 않는다.
*/
const SKIP_INSIDE = "textarea,input,select,option,script,style,code,pre,[contenteditable]";
let fiberKey: string | null = null;
function reactOwned(node: Node | null): boolean {
  if (!node) return false;
  if (fiberKey && fiberKey in node) return true;
  const key = Object.keys(node).find((k) => k.startsWith("__reactFiber$"));
  if (key) fiberKey = key;
  return Boolean(key);
}
function bindNode(text: Node) {
  const parent = text.parentElement;
  if (!parent || parent.closest(SKIP_INSIDE)) return;
  // 글 하나뿐인 요소(<span>글</span>)는 React 가 글 토막 대신 요소에 표시를 단다
  if (!reactOwned(text) && !(parent.childNodes.length === 1 && reactOwned(parent))) return;
  const before = text.nodeValue ?? "";
  if (!before.includes(" ")) return;
  const after = bindTextPhrases(before);
  if (after !== before) text.nodeValue = after;
}
function bindTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return bindNode(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) bindNode(n);
}

/** (site)/layout 에 앱일 때만 하나. 웹에는 두지 않는다 */
export function AppTextScaleHost() {
  const scale = useAppTextScale();
  const pathname = usePathname();

  // 크기: 저장된 값을 바로 읽는다(하이드레이션 첫 그림의 "보통"으로 인라인 스크립트가 단 확대를 잠깐 벗기지 않게)
  useEffect(() => {
    const on = appTextScaleOn(readScale(), pathname);
    const html = document.documentElement;
    html.style.zoom = on ? APP_TEXT_SCALE_BIG : "";
    html.toggleAttribute(APP_TEXT_SCALE_ATTR, on);
  }, [scale, pathname]);

  // 앱 화면 밖(관리자 등)으로 나가면 되돌린다
  useEffect(
    () => () => {
      document.documentElement.style.zoom = "";
      document.documentElement.removeAttribute(APP_TEXT_SCALE_ATTR);
    },
    [],
  );

  // 낱말 묶음: 큰 글씨일 때만. 시트는 body 로 나가 그려지므로 body 전체를 본다. 늦게 하이드레이션되는 구역을 위해 조금 뒤 두 번 더 훑는다
  useEffect(() => {
    if (!appTextBindOn(readScale(), pathname)) return;
    const root = document.body;
    const run = () => bindTree(root);
    run();
    const timers = [800, 2500].map((ms) => window.setTimeout(run, ms));
    // 바꾼 글은 다시 걸리지 않아(띄어쓰기가 없어짐) 되돌림 없이 멈춘다
    const watch = new MutationObserver((list) =>
      list.forEach((m) => (m.type === "characterData" ? bindTree(m.target) : m.addedNodes.forEach(bindTree))),
    );
    watch.observe(root, { subtree: true, childList: true, characterData: true });
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      watch.disconnect();
    };
  }, [scale, pathname]);

  return null;
}

const SCALES = [
  { value: APP_TEXT_SCALE_NORMAL, label: "보통" },
  { value: APP_TEXT_SCALE_BIG, label: "크게" },
];

/**
 * 홈 위쪽 줄의 글씨 크기(홈 B안, A/B 테스트). 마이의 글자 크기와 같은 값을 바꾼다.
 * 웹 머리글의 화면 크기(home-draft/screen-scale-control.tsx compact)와 같은 모양: 크기가 다른 "가" 두 글자를 알약 안에 두고
 * 고른 글자만 흰 동그라미로 띄운다. 무엇인지는 단추 이름(글씨 보통 · 크게)이 알려 준다. 누름 영역은 tap-44 로 44px.
 * 위쪽 줄 바탕이 연회색이라 알약은 한 단계 짙은 회색으로.
 */
export function AppTextScaleSwitch() {
  const scale = useAppTextScale();
  const items = [
    { value: APP_TEXT_SCALE_NORMAL, label: "보통", size: "text-[13px]" },
    { value: APP_TEXT_SCALE_BIG, label: "크게", size: "text-[17px]" },
  ];
  return (
    <div role="radiogroup" aria-label="글씨 크기" className="flex items-center gap-0.5 rounded-full bg-slate-200/70 p-1">
      {items.map((x) => {
        const on = scale === x.value;
        return (
          <button
            key={x.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`글씨 ${x.label}`}
            onClick={() => chooseScale(x.value)}
            className={cn(
              "relative tap-44 flex size-8 items-center justify-center rounded-full leading-none font-semibold transition-colors duration-200",
              x.size,
              on ? "bg-white text-baro-navy shadow-chip" : "text-slate-500",
            )}
          >
            가
          </button>
        );
      })}
    </div>
  );
}

/** 앱 마이 "글자 크기" 한 줄(확정안 TextScaleRow, 12/7 간결하게): 아이콘 · 제목, 오른쪽에 보통 · 크게 고르는 작은 칸 */
export function AppTextScaleRow() {
  const scale = useAppTextScale();
  return (
    <div className="flex items-center gap-3 px-5 py-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
        <ALargeSmall className="size-5" aria-hidden />
      </span>
      <span className="flex-1 text-body-1 font-semibold whitespace-nowrap text-slate-900">글자 크기</span>
      <div role="radiogroup" aria-label="글자 크기" className="flex shrink-0 rounded-xl bg-baro-field p-1">
        {SCALES.map((x) => {
          const on = scale === x.value;
          return (
            <button
              key={x.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => chooseScale(x.value)}
              className={cn("h-10 rounded-lg px-3.5 text-body-2", on ? "bg-white font-semibold text-slate-900 shadow-sm" : "font-medium text-slate-600")}
            >
              {x.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
