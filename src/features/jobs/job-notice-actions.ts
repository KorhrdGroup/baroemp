"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { isJobNoticeKind } from "@/lib/notices/kakao-notice-rules";
import { setJobNotice, type SetJobNoticeResult } from "@/services/kakao-notice.service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 공고 상세의 "카카오톡으로 받기" 켜기 · 끄기 */
export async function setJobNoticeAction(input: { jobId: string; kind: string; on: boolean }): Promise<SetJobNoticeResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "로그인이 끊겼어요. 다시 로그인해 주세요." };
  if (!UUID.test(String(input.jobId)) || !isJobNoticeKind(input.kind)) return { ok: false, error: "잘못된 요청이에요." };
  try {
    const r = await setJobNotice(user.id, input.jobId, input.kind, input.on === true);
    // 목록에 갔다가 뒤로 와도 켠 그대로 보이게
    if (r.ok) revalidatePath(`/jobs/${input.jobId}`);
    return r;
  } catch (error) {
    console.error("[kakao-notice] 신청 실패", error);
    return { ok: false, error: "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요." };
  }
}
