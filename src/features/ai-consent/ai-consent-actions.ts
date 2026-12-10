"use server";

import { revalidatePath } from "next/cache";
import { requireSessionUser } from "@/lib/auth/session";
import { grantAiConsent, revokeAiConsent } from "./ai-consent.server";
import { parseAiConsentSource } from "@/features/auth/signup-consents";

/*
  외부 AI 전송 동의 저장 · 철회(동의 창 · 앱 설정 · 웹 내 정보).
  회원에게 보일 실패는 던지지 않고 값으로 돌려준다 — 운영 빌드는 서버 액션이 던진 오류 글을 일반 문구로 바꾼다.
*/

/** input.source: 소셜 가입 마무리 창처럼 동의 창이 아닌 곳에서 부를 때 활동 기록에 남길 출처(허용 목록 밖이면 무시). */
export async function grantAiConsentAction(input?: {
  source?: string;
}): Promise<{ ok: true; consentAt: string } | { ok: false; error: string }> {
  const user = await requireSessionUser();
  try {
    const consentAt = await grantAiConsent(user.id, { source: parseAiConsentSource(input?.source) });
    revalidatePath("/mypage/settings");
    revalidatePath("/mypage/account");
    return { ok: true, consentAt };
  } catch (error) {
    console.error("[ai-consent] 동의 저장 실패", error instanceof Error ? error.message : error);
    return { ok: false, error: "동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}

export async function revokeAiConsentAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireSessionUser();
  try {
    await revokeAiConsent(user.id);
    revalidatePath("/mypage/settings");
    revalidatePath("/mypage/account");
    return { ok: true };
  } catch (error) {
    console.error("[ai-consent] 동의 철회 실패", error instanceof Error ? error.message : error);
    return { ok: false, error: "철회하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}
