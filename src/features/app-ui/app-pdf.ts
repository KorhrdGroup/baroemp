"use client";

import { trackResumeExportedAction } from "@/features/resume/resume-actions";
import { createPrintLinkAction } from "@/features/print-link/print-link-actions";
import { openExternalUrl } from "@/lib/app-shell/open-external";
import type { PrintKind } from "@/lib/print-link/print-token";

/*
  앱 "PDF로 저장"(이력서 · 자기소개서). 앱 웹뷰는 window.print 를 받지 않아 두 길로 나눈다.
  (B) 새 앱 빌드: 앱 껍데기의 BaroPrint 플러그인(apps/mobile — iOS SceneDelegate.swift · 안드로이드 BaroPrintPlugin.java)이
      지금 웹뷰 화면을 휴대폰 인쇄창으로 보낸다. 인쇄창에서 PDF로 저장 · 공유가 된다. 찍히는 것은 부른 쪽이 깔아 둔 인쇄 전용 사본
      (웹과 같은 ResumePreview · CoverLetterPreview, globals.css 인쇄 규칙이 .print-document 만 남긴다)이다.
  (A) 옛 앱 빌드(플러그인 없음): 서버가 만든 10분짜리 인쇄 주소(createPrintLinkAction)를 휴대폰 기본 브라우저로 연다.
      그 화면이 인쇄창을 띄운다(src/app/print/[token]). 브라우저 쪽은 저장된 내용을 찍는다.
  새 빌드에는 플러그인이 있어 B, 옛 빌드에는 없어 A 로 저절로 갈린다. 웹(컴퓨터 · 모바일웹)은 이 파일을 쓰지 않는다(window.print 그대로).
*/

const PLUGIN = "BaroPrint";

type CapacitorLike = {
  isPluginAvailable?: (name: string) => boolean;
  Plugins?: Record<string, { print?: (o: { name: string }) => Promise<unknown> } | undefined>;
};

function capacitor(): CapacitorLike | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: CapacitorLike }).Capacitor;
}

/** 이 앱 빌드에 앱 안 인쇄(BaroPrint)가 있는지 */
export function hasAppPrint(): boolean {
  const cap = capacitor();
  if (!cap) return false;
  if (cap.isPluginAvailable) return cap.isPluginAvailable(PLUGIN);
  return typeof cap.Plugins?.[PLUGIN]?.print === "function";
}

/** 누른 뒤 인쇄창 · 브라우저가 열리기까지 */
export const APP_PDF_WORKING = "PDF 화면을 여는 중이에요…";
/** 브라우저로 열었을 때 남기는 안내(앱 화면은 그대로 남는다) */
export const APP_PDF_OPENED_NOTE = "휴대폰 브라우저에 PDF 화면을 열었어요. 인쇄 화면에서 'PDF로 저장'(아이폰은 공유 → 파일에 저장)을 고르세요.";
/** 옛 빌드에서 고친 뒤 저장하지 않았을 때: 브라우저는 저장된 내용을 찍는다 */
export const APP_PDF_SAVE_FIRST = "고친 내용을 먼저 저장해 주세요. 저장한 내용으로 PDF를 만들어요.";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** 처리 중(두 번 누름 막기 — 주소 두 개 · 브라우저 두 번 · 기록 두 번이 생기지 않게) */
let busy = false;

/**
 * PDF로 저장. 돌려주는 값은 화면에 띄울 안내(없으면 null), bad 면 실패 안내.
 * - showCopy: (B)에서 인쇄 전용 사본을 깐다. 미리보기 판이 닫히는 움직임(약 .22초)이 끝나고 사본이 그려진 뒤 인쇄창을 연다.
 * - dirty: 고친 뒤 저장하지 않았는지. (A)는 저장된 내용을 찍으므로 먼저 저장하라고 안내한다. (B)는 지금 화면 값을 찍어 상관없다(웹과 같다).
 */
export async function saveAppPdf(o: { kind: PrintKind; id: string; name: string; showCopy: () => void; dirty?: boolean }): Promise<{ text: string; bad?: boolean } | null> {
  // 이미 처리 중이면 아무 것도 하지 않는다. null 이라 부른 쪽이 방금 띄운 "여는 중" 안내를 지운다(남아 멈춰 보이지 않게)
  if (busy) return null;
  busy = true;
  try {
    return await savePdf(o);
  } finally {
    // 브라우저로 넘어가는 동안 한 번 더 눌리지 않게 잠깐 더 잡아 둔다
    setTimeout(() => {
      busy = false;
    }, 1500);
  }
}

async function savePdf(o: { kind: PrintKind; id: string; name: string; showCopy: () => void; dirty?: boolean }): Promise<{ text: string; bad?: boolean } | null> {
  if (hasAppPrint()) {
    o.showCopy();
    await wait(450);
    try {
      await capacitor()!.Plugins![PLUGIN]!.print!({ name: o.name });
      // 웹 "PDF로 저장"과 같은 내보내기 기록(이력서만, 웹도 자기소개서는 남기지 않는다). 인쇄창이 열린 뒤에 — 실패해 아래 A 로 가면 A 가 남긴다
      if (o.kind === "resume") void trackResumeExportedAction(o.id, "pdf").catch(() => {});
      return null;
    } catch {
      // 앱 인쇄창이 안 열리면 브라우저로 연다(아래 A)
    }
  }

  if (o.dirty) return { text: APP_PDF_SAVE_FIRST };
  const r = await createPrintLinkAction(o.kind, o.id).catch(() => ({ error: "PDF 화면을 열지 못했어요. 잠시 뒤 다시 해 주세요." }));
  if ("error" in r) return { text: r.error, bad: true };
  // 앱 안에서는 지금 창을 그 주소로 보낸다(openExternalUrl). 주소가 앱 안에서 여는 도메인(allowNavigation) 밖이라
  // 앱 껍데기가 막고 휴대폰 기본 브라우저로 넘긴다. 이 넘김은 새 창(window.open)이 아니라 누름 직후가 아니어도 막히지 않는다
  // (iOS WebViewDelegationHandler · 안드로이드 Bridge.launchIntent 가 주소만 보고 넘긴다).
  openExternalUrl(r.url);
  return { text: APP_PDF_OPENED_NOTE };
}
