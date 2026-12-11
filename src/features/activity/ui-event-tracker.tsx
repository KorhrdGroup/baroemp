"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { getOrCreateAnonymousId } from "@/lib/anonymous/anonymous-id";
import { HOME_AB_COOKIE, homeAbVariantLabel } from "@/lib/experiments/home-ab";

/*
  화면 이동 · 버튼 누름 기록. 웹 · 앱 모두 (사이트 레이아웃에 한 번 넣는다). 받는 곳: /api/track → ui_events 표.
  - 화면: 경로가 바뀔 때마다 screen_viewed { path, from }.
  - 버튼: 링크 · 단추를 누르면 ui_clicked { label, target, zone, path }.
    label 은 data-track → aria-label → 그 단추의 글자(짧게) 순서. 이력서 · 자기소개서 · 내 정보처럼 본인이 쓴 글이
    단추 글자가 될 수 있는 화면에서는 data-track · aria-label 만 쓴다. 입력 칸 값은 읽지 않는다.
    zone 은 가장 가까운 [data-track-zone] 또는 aria-label 이 있는 nav · header · section · form 이름.
  - 홈 A/B 그룹(쿠키 baro-ab-home)이 있으면 모든 기록에 variant("home:a" · "home:b")를 붙인다(lib/experiments/home-ab.ts).
  - sendBeacon 으로 보낸다: 기다리지 않고, 화면을 떠나도 보내지고, 찜 · 저장 같은 서버 액션 줄에 끼지 않는다.
*/

type UiEventPayload = {
  eventType: "screen_viewed" | "ui_clicked" | "push_opened";
  path?: string;
  from?: string;
  label?: string;
  target?: string;
  zone?: string;
  /** push_opened 일 때만: 어느 푸시(관리자 발송 기록 번호)였는지 */
  campaignId?: string;
};

/** 본인이 쓴 글(이력서 제목 · 경험 문장 · 이름)이 단추 글자로 보일 수 있는 화면. */
const PRIVATE_TEXT_PATHS = [/^\/resume/, /^\/cover-letter/, /^\/mypage/, /^\/onboarding/, /^\/experience/, /^\/consulting/];

/** 홈 A/B 그룹 쿠키를 기록용 이름으로. 없으면 undefined. */
function homeAbVariant(): string | undefined {
  try {
    const hit = document.cookie.split("; ").find((c) => c.startsWith(`${HOME_AB_COOKIE}=`));
    return homeAbVariantLabel(hit?.slice(HOME_AB_COOKIE.length + 1));
  } catch {
    return undefined;
  }
}

function send(payload: UiEventPayload) {
  try {
    const body = JSON.stringify({ ...payload, variant: homeAbVariant(), anonymousId: getOrCreateAnonymousId() || undefined });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/track", body)) {
      return;
    }
    void fetch("/api/track", { method: "POST", body, keepalive: true, credentials: "same-origin" }).catch(() => {});
  } catch {
    /* 기록 실패는 무시 */
  }
}

/** 알림을 눌러 앱이 열렸을 때(app-push 의 리스너가 부른다). target 은 알림이 여는 경로, campaignId 는 알림 데이터의 cid. */
export function trackPushOpened(target: string, campaignId?: string) {
  send({ eventType: "push_opened", target, path: window.location.pathname, campaignId });
}

/** 단추 · 링크 바로 아래 글자만(안에 든 카드 본문까지 읽지 않게). */
function ownText(el: HTMLElement): string {
  let text = "";
  el.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? "";
    else if (node instanceof HTMLElement && /^(SPAN|STRONG|B|EM|SVG|I)$/i.test(node.tagName) && node.childElementCount === 0) {
      text += " " + (node.textContent ?? "");
    }
  });
  return text.replace(/\s+/g, " ").trim();
}

function labelOf(el: HTMLElement): string | undefined {
  const explicit = el.closest<HTMLElement>("[data-track]")?.dataset.track;
  if (explicit) return explicit;
  const aria = el.getAttribute("aria-label");
  if (aria) return aria;
  if (PRIVATE_TEXT_PATHS.some((re) => re.test(window.location.pathname))) return undefined;
  const text = ownText(el);
  return text ? text.slice(0, 30) : undefined;
}

function zoneOf(el: HTMLElement): string | undefined {
  const marked = el.closest<HTMLElement>("[data-track-zone]")?.dataset.trackZone;
  if (marked) return marked;
  const landmark = el.closest<HTMLElement>("nav[aria-label], header[aria-label], section[aria-label], form[aria-label]");
  return landmark?.getAttribute("aria-label") ?? undefined;
}

export function UiEventTracker() {
  const pathname = usePathname();
  const previous = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!pathname || previous.current === pathname) return;
    send({ eventType: "screen_viewed", path: pathname, from: previous.current });
    previous.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("a, button, [role='button']");
      if (!el || el.closest("[data-track-ignore]")) return;
      let target: string | undefined;
      if (el instanceof HTMLAnchorElement && el.href) {
        try {
          const url = new URL(el.href, window.location.href);
          target = url.origin === window.location.origin ? url.pathname : undefined;
        } catch {
          /* 잘못된 주소는 건너뛴다 */
        }
      }
      send({ eventType: "ui_clicked", path: window.location.pathname, label: labelOf(el), target, zone: zoneOf(el) });
    };
    // 캡처 단계에서 듣는다 — 링크가 화면을 바꾸기 전에, 다른 처리가 전파를 막아도 기록되게.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
