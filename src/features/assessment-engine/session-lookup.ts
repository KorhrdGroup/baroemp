import type { AssessmentSession } from "@/types";

/**
 * 브라우저 번호(anonymousId)로 찾은 세션 중 회원 세션은 빼낸다. 예전엔 회원 진단에도 브라우저 번호가 같이 남아,
 * 공용 PC 에서 로그아웃 뒤 다음 사람이 앞사람의 이어하기 안내를 보거나 새로 시작하면서 앞사람 진단을 닫아 버렸다.
 * 회원 id 로 찾은 경우(userId 있음)는 이미 본인 세션만 나오므로 그대로 둔다.
 */
export function ownedByLookup(session: Pick<AssessmentSession, "userId">, lookup: { userId?: string }): boolean {
  return Boolean(lookup.userId) || !session.userId;
}
