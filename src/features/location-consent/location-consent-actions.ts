"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getCurrentUser, requireSessionUser } from "@/lib/auth/session";
import { APP_HERE_COOKIE } from "@/lib/app-shell/app-jobs-near";
import { parseLocationUsePurpose } from "@/lib/consent/location-consent";
import { deleteLocationUseRecords, grantLocationConsent, recordLocationUse, revokeLocationConsent } from "./location-consent.server";

/*
  위치기반서비스 이용약관 동의 저장 · 철회 · 이용 기록(동의 창 · 앱 설정 · 웹 내 정보 · 지도).
  회원에게 보일 실패는 던지지 않고 값으로 돌려준다 — 운영 빌드는 서버 액션이 던진 오류 글을 일반 문구로 바꾼다.
*/

const ANON_COOKIE = "baro_anonymous_id";

function revalidateConsentScreens() {
  revalidatePath("/mypage/settings");
  revalidatePath("/mypage/account");
}

/** 회원 동의 저장(비회원은 화면이 기기에만 둔다 — 이 액션을 부르지 않는다) */
export async function grantLocationConsentAction(input?: {
  source?: string;
}): Promise<{ ok: true; consentAt: string } | { ok: false; error: string }> {
  const user = await requireSessionUser();
  try {
    const source = input?.source === "settings" || input?.source === "prompt" ? input.source : undefined;
    const consentAt = await grantLocationConsent(user.id, { source });
    revalidateConsentScreens();
    return { ok: true, consentAt };
  } catch (error) {
    console.error("[location-consent] 동의 저장 실패", error instanceof Error ? error.message : error);
    return { ok: false, error: "동의를 저장하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}

/**
 * 철회(회원 · 비회원 모두). 위치 쿠키(baro_app_here)를 지우고, 이용 · 제공사실 확인자료를 파기한다.
 * 회원은 profiles.location_consent_at 도 비운다. 비회원의 기기 저장(localStorage)은 화면이 지운다.
 */
export async function revokeLocationConsentAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  const [user, jar] = await Promise.all([getCurrentUser(), cookies()]);
  try {
    jar.delete(APP_HERE_COOKIE);
    if (user) await revokeLocationConsent(user.id);
    const anonymousId = jar.get(ANON_COOKIE)?.value;
    if (anonymousId) await deleteLocationUseRecords({ anonymousId });
    revalidateConsentScreens();
    return { ok: true };
  } catch (error) {
    console.error("[location-consent] 동의 철회 실패", error instanceof Error ? error.message : error);
    return { ok: false, error: "철회하지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}

/**
 * 지도 "내 위치"처럼 화면(기기)에서 위치를 쓴 때의 이용 기록. 좌표는 받지 않는다(용도만).
 * 회원은 세션, 비회원은 이 기기 비회원 번호(쿠키). 하루 한 번만 남는다(recordLocationUse).
 */
export async function recordLocationUseAction(purpose: string): Promise<void> {
  const p = parseLocationUsePurpose(purpose);
  if (!p) return;
  const [user, jar] = await Promise.all([getCurrentUser(), cookies()]);
  // 회원이 동의를 철회(null)했으면 쓰지 않았어야 한다 — 기록하지 않는다
  if (user && user.locationConsentAt === null) return;
  await recordLocationUse({ userId: user?.id ?? null, anonymousId: jar.get(ANON_COOKIE)?.value ?? null, purpose: p });
}
