import "server-only";
import { linkAnonymousCareerDataToUser } from "@/services/identity-link.service";
import { syncOneTimePoints } from "@/services/points.service";

/**
 * 로그인/회원가입 성공 흐름에서 호출하는 안전 래퍼.
 * anonymous 데이터 병합은 "있으면 좋은" 보조 기능이므로 실패해도 로그인/가입 자체를 막지 않는다
 * (Member-first가 우선이라는 스펙 13번 원칙 - 병합 실패로 정상 Flow가 깨지면 안 된다).
 */
export async function linkAnonymousCareraDataToUserSafe(anonymousId: string, userId: string): Promise<void> {
  try {
    await linkAnonymousCareerDataToUser(anonymousId, userId);
  } catch (err) {
    console.error("[anonymous-merge] anonymous 데이터 병합 실패 (로그인/가입은 계속 진행):", err);
  }
  /*
    교육포인트: 비회원 때 한 진단이 방금 회원 것이 됐으면 진단 5,000P 를 바로 준다(12/10 Opus 점검).
    가입 때 인증 축하 지급(registerPointPhone)은 옮기기 전에 돌아 진단을 "안 한 것"으로 셌다.
    미인증 회원이면 바로 끝나고, 오류는 안에서 삼킨다(로그인 · 가입을 막지 않음). 이미 받은 것은 DB 가 다시 주지 않는다.
  */
  await syncOneTimePoints(userId, { note: true });
}
