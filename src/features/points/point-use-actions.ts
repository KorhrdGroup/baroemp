"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { CONSENT_VERSION, isAllowedAmount, isUsePlaceId, type PointUseErrorCode } from "@/lib/points/use-places";
import { normalizeCertNames } from "@/lib/points/cert-list";
import { isPlaceOpen, requestPointUse } from "@/services/point-use.service";

/**
 * 교육포인트 쓰기(사용 신청) — 앱 쓰기 화면(app-points-use.tsx)이 부른다(12/9, DB 0115).
 * - 로그인한 본인만. 회원 id 는 받지 않고 세션에서만 꺼낸다. 이름은 프로필 이름(getCurrentUser 가 profiles 에서 읽은 값).
 * - 제3자 제공 동의(consent === true)가 없으면 거절. 동의 문구 버전(CONSENT_VERSION)을 함께 남긴다.
 * - 운영 빌드는 던진 오류 글을 지우므로 던지지 않고 코드만 돌려준다 → 화면이 코드별 한국어 문구(POINT_USE_ERROR_MESSAGES)를 띄운다.
 * - 잔액 · 인증 · 30초 안 똑같은 신청 · 허용 금액은 DB 함수가 잠근 채 다시 확인한다(여기 검사는 모양 거르기).
 * - 자격증 발급비(cert)는 어느 자격증인지(certNames, 자격증 목록 cert-list.ts 에 있는 이름 1~10개)가 꼭 있어야 한다(12/10).
 *   포인트는 자격증 수와 상관없이 고른 금액 한 번만 쓴다. 학점은행제는 무시한다.
 */
export async function requestPointUseAction(input: {
  place: string;
  amount: number;
  consent: boolean;
  certNames?: string[];
}): Promise<{ ok: true; id: string } | { ok: false; code: PointUseErrorCode }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, code: "login_required" };
  if (!(await pointsVisible())) return { ok: false, code: "hidden" };

  const { place, amount, consent, certNames } = input ?? ({} as typeof input);
  if (!isUsePlaceId(place)) return { ok: false, code: "invalid_place" };
  if (!isPlaceOpen(place)) return { ok: false, code: "credit_closed" };
  if (!isAllowedAmount(place, amount)) return { ok: false, code: "invalid_amount" };
  const certs = place === "cert" ? normalizeCertNames(certNames) : null;
  if (place === "cert" && !certs) return { ok: false, code: "cert_required" };
  if (consent !== true) return { ok: false, code: "consent_required" };

  const result = await requestPointUse({
    userId: user.id,
    place,
    amount,
    name: user.name?.trim() ?? "",
    consentVersion: CONSENT_VERSION,
    certNames: certs ?? undefined,
  });
  if (result.ok) {
    revalidatePath("/mypage/points");
    revalidatePath("/mypage");
    revalidatePath("/");
  }
  return result;
}
