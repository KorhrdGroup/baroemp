/*
  광고성 앱 푸시 규칙(정보통신망법 제50조 · 개인정보처리방침 제15조 · 마케팅 수신 동의 본문).
  - 제목 앞 "(광고)", 내용 끝 수신 거부 방법.
  - 오후 9시 ~ 다음 날 오전 8시(한국 시간)에는 보내지 않는다(따로 야간 동의를 받지 않으므로).
  "use server" 파일(push-actions)은 값을 내보낼 수 없어 여기에 둔다. 테스트: ad-push-rules.test.ts
*/

export const AD_PUSH_PREFIX = "(광고) ";
export const AD_PUSH_OPT_OUT = "\n수신 거부: 앱 › 마이 › 알림 › 교육 · 이벤트 소식 끄기";

/** 광고 제목 · 내용 꾸미기(이미 "(광고)"로 시작하면 두 번 붙이지 않는다) */
export function decorateAdPush(title: string, body: string): { title: string; body: string } {
  return {
    title: title.startsWith("(광고)") ? title : `${AD_PUSH_PREFIX}${title}`,
    body: `${body}${AD_PUSH_OPT_OUT}`,
  };
}

/** 한국 시간으로 광고를 보내면 안 되는 시각인지(21:00 ~ 다음 날 07:59) */
export function isAdQuietHour(now: Date): boolean {
  const hourKst = (now.getUTCHours() + 9) % 24;
  return hourKst >= 21 || hourKst < 8;
}
