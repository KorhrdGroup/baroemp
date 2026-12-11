"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prepareMemberAssessmentCleanup } from "@/services/member-assessment-cleanup.service";
import { listResumeIdsForUser, removeResumePhotos } from "@/services/resume-photo-cleanup.service";
import { requireSessionUser } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { revokeAppleTokenForUser } from "@/lib/auth/social-oauth";

export interface WithdrawState {
  error?: string;
}

/**
 * 회원 탈퇴.
 *
 * 로그인 계정(auth.users)까지 지운다. 로그인 정보를 남겨 두면 같은 아이디로 다시 들어와
 * "탈퇴했는데 계정이 살아 있는" 상태가 된다. auth.users 를 지우면 profiles 가 따라 지워지고
 * (profiles.id → auth.users ON DELETE CASCADE), 이력서·자소서·찜·진단 같은 회원 데이터도
 * profiles 를 참조하며 함께 지워진다. 활동 로그처럼 통계로 남는 표는 회원 열만 비워진다(SET NULL).
 *
 * 지우기 전에 탈퇴 사실만 한 줄 남긴다 - 이 기록도 회원 열이 비워진 채 통계로만 남는다.
 */
export async function withdrawAction(input?: { reason?: string; detail?: string }): Promise<WithdrawState> {
  const user = await requireSessionUser();

  const admin = createAdminSupabaseClient();
  if (!admin) return { error: "지금은 탈퇴를 처리할 수 없어요. 잠시 후 다시 시도해주세요." };

  /*
    떠나는 이유는 계정과 함께 사라지면 안 된다 - 무엇을 고쳐야 하는지가 여기서만 나온다.
    활동 로그는 회원 열이 비워진 채(SET NULL) 남으므로, 누구인지는 지워지고 이유만 통계로 남는다.
  */
  // 애플로 가입한 회원이면 애플 쪽 연결도 끊는다(앱스토어 심사 요구). 실패해도 탈퇴는 계속한다.
  const appleRevoke = await revokeAppleTokenForUser(user.id).catch(() => "failed" as const);
  if (appleRevoke === "failed") console.error("[withdraw] apple token revoke failed", { userId: user.id });
  if (appleRevoke === "missing") console.warn("[withdraw] apple member without stored token — not revoked", { userId: user.id });

  // 애플 연결 해제 결과(revoked · failed · missing)도 함께 남긴다 — 서버 로그를 뒤지지 않고 관리자 화면 · DB 에서 바로 확인하게.
  // 애플과 상관없는 회원("none")은 남기지 않는다.
  await logActivityEvent({
    userId: user.id,
    eventType: "account_withdrawn",
    entityType: "career_profile",
    metadata: {
      ...(input?.reason ? { reason: input.reason } : {}),
      ...(input?.detail ? { detail: input.detail.slice(0, 300) } : {}),
      ...(appleRevoke !== "none" ? { appleRevoke } : {}),
    },
  }).catch(() => {});

  // 진단 기록은 회원 열만 비워진 채(SET NULL) 남아 같은 기기로 다시 가입하면 되살아난다 → 지울 기록을 골라 두고,
  // 계정이 실제로 지워진 뒤에 지운다(이 기기에서 비회원으로 남긴 진단도 함께). 실패해도 탈퇴는 계속한다.
  // 기기 번호 쿠키는 지우지 않는다: 브라우저 저장소에 같은 번호가 남아, 쿠키만 지우면 탈퇴 뒤 비회원 진단이 404가 된다.
  const anonymousId = (await cookies()).get("baro_anonymous_id")?.value || undefined;
  const cleanup = await prepareMemberAssessmentCleanup(admin, { userId: user.id, anonymousId });
  // 증명사진 파일은 저장소에 따로 있어 DB 와 함께 지워지지 않는다 — 이력서 id 를 먼저 읽어 두고, 계정을 지운 뒤 지운다.
  const resumeIds = await listResumeIdsForUser(admin, user.id);

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { error: "탈퇴 처리에 실패했어요. 잠시 후 다시 시도해주세요." };
  await cleanup.run();
  await removeResumePhotos(admin, resumeIds);

  // 계정이 사라졌으므로 이 브라우저의 세션 쿠키도 정리한다.
  const supabase = await createServerSupabaseClient();
  if (supabase) await supabase.auth.signOut();

  redirect("/?withdrawn=1");
}
