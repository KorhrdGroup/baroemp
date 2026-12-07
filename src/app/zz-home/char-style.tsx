"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
  캐릭터 그림체 고르기(12/3): 세 시안 모두 3D(입체 · 무광)와 2D(평면 · 옅은 테두리) 캐릭터를 하나씩 두고 바꿔 본다.
  A 3D 바로취업 새 / 2D 평면 오리, B 2.5D 새싹 화분 / 2D 새싹 화분, C 2.5D 다람쥐 / 2D 다람쥐.
  값은 localStorage 에 두어 나란히 보기(/zz-home)의 토글이 틀 안 시안(같은 주소의 iframe)에도 곧바로 닿는다(storage 이벤트).
  휴대폰에서는 주소에 ?char=2d 를 붙여 열면 그 그림체로 바뀐다.
*/
export type CharStyle = "3d" | "2d";
const KEY = "zz-char";
const CHANGE = "zz-char-change";

function read(): CharStyle {
  try {
    return localStorage.getItem(KEY) === "2d" ? "2d" : "3d";
  } catch {
    return "3d";
  }
}
export function setCharStyle(style: CharStyle) {
  try {
    localStorage.setItem(KEY, style);
  } catch {}
  window.dispatchEvent(new Event(CHANGE));
}
const subscribe = (fn: () => void) => {
  window.addEventListener(CHANGE, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(CHANGE, fn);
    window.removeEventListener("storage", fn);
  };
};
export const useCharStyle = () => useSyncExternalStore(subscribe, read, (): CharStyle => "3d");

/** 확정안 오리 단계 그림. 0일은 둥지 속 알(12/7, 발 달린 알이 징그럽다는 의견). A 는 그대로 발 달린 알(duck*-0) */
export const finalDuckSrc = (char: CharStyle, stage: number) => `/zz-home/duck${char}-${stage === 0 ? "nest" : stage}.png`;

/** 주소의 ?char=2d · ?char=3d 를 받아 둔다. layout 에 하나. */
export function CharStyleFromUrl() {
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("char");
    if (q === "2d" || q === "3d") setCharStyle(q);
  }, []);
  return null;
}
