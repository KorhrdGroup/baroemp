"use server";

import { getCurrentUser } from "@/lib/auth/session";
import { getCoverLetterRepository, getResumeRepository } from "@/lib/repositories";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { createPrintToken, type PrintKind } from "@/lib/print-link/print-token";
import { getPrintLinkKey } from "@/lib/print-link/print-link-key";
import { PRINT_LINK_ORIGIN } from "@/lib/print-link/print-origin";

/**
 * 앱 "PDF로 저장"(옛 앱 빌드): 로그인한 주인이 자기 이력서 · 자기소개서의 10분짜리 인쇄 주소를 받는다.
 * 앱은 이 주소를 휴대폰 기본 브라우저로 열고, 브라우저의 인쇄창에서 PDF로 저장한다(src/app/print/[token]).
 *
 * 실패는 throw 하지 않고 { error } 로 돌려준다 — 운영에서는 서버 함수가 던진 글이 가려져 회원이 무슨 일인지 모른다.
 * 이력서는 웹 "PDF로 저장"과 같은 내보내기 기록(resume_exported, pdf)을 남긴다(웹 trackResumeExportedAction 과 같은 때: 누른 때).
 */
export async function createPrintLinkAction(kind: PrintKind, id: string): Promise<{ url: string } | { error: string }> {
  try {
    const user = await getCurrentUser();
    if (!user) return { error: "로그인이 풀렸어요. 다시 로그인한 뒤 눌러 주세요." };
    if (kind !== "resume" && kind !== "cover-letter") return { error: "PDF로 저장할 문서를 찾지 못했어요." };

    const doc = kind === "resume" ? await getResumeRepository().findById(id) : await getCoverLetterRepository().findById(id);
    if (!doc || doc.userId !== user.id) {
      return { error: kind === "resume" ? "이력서를 찾지 못했어요. 목록에서 다시 열어 주세요." : "자기소개서를 찾지 못했어요. 목록에서 다시 열어 주세요." };
    }

    const key = getPrintLinkKey();
    if (!key) return { error: "지금은 PDF 화면을 열 수 없어요. 잠시 뒤 다시 해 주세요." };
    const token = createPrintToken({ kind, id: doc.id, userId: user.id }, key);

    if (kind === "resume") {
      // 기록이 실패해도 PDF 는 연다(웹도 기록 실패를 무시한다)
      await logActivityEvent({ userId: user.id, eventType: "resume_exported", entityType: "resume", entityId: doc.id, metadata: { format: "pdf" } }).catch(() => {});
    }
    return { url: `${PRINT_LINK_ORIGIN}/print/${token}` };
  } catch (err) {
    console.error("[print-link] 인쇄 주소를 만들지 못함", err);
    return { error: "PDF 화면을 열지 못했어요. 잠시 뒤 다시 해 주세요." };
  }
}
