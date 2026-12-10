/*
  외부 AI(Anthropic Claude, 미국) 전송 동의 — 서버 · 화면이 같이 쓰는 값과 판단(서버 전용 코드 없음).
  애플 심사 5.1.2(i): 제3자 AI 로 개인정보를 보내기 전에 알리고 명시적으로 동의를 받아야 한다.

  - 서버: AI 를 부르는 액션 맨 앞에서 동의를 확인하고, 없으면 외부로 보내지 않고 AI_CONSENT_REQUIRED 를 "값으로" 돌려준다.
    (운영 빌드는 서버 액션이 던진 오류 글을 일반 문구로 바꿔 화면이 구분할 수 없다)
  - 화면: runWithAiConsent 로 액션을 감싸면, 그 값을 받았을 때 동의 창을 띄우고 동의하면 같은 동작을 한 번 더 부른다.
*/

export const AI_CONSENT_REQUIRED = "AI_CONSENT_REQUIRED" as const;

export interface AiConsentRequired {
  code: typeof AI_CONSENT_REQUIRED;
}

export function aiConsentRequired(): AiConsentRequired {
  return { code: AI_CONSENT_REQUIRED };
}

export function isAiConsentRequired(value: unknown): value is AiConsentRequired {
  return typeof value === "object" && value !== null && (value as { code?: unknown }).code === AI_CONSENT_REQUIRED;
}

/**
 * 이번 요청을 막아야 하는지. 외부 AI 를 쓰지 않는 환경(키 없음 → 로컬 Mock)은 밖으로 나가는 게 없어 묻지 않는다.
 * 동의 시각이 있으면 통과, 없으면 동의 필요.
 */
export function decideAiConsent(input: { externalAi: boolean; consentAt: string | null | undefined }): AiConsentRequired | null {
  if (!input.externalAi) return null;
  return input.consentAt ? null : aiConsentRequired();
}

/** 동의를 저장했는데도 서버가 또 동의 필요를 돌려줄 때(저장 직후 읽기 지연 · 다른 기기에서 철회 등) 회원에게 보이는 안내. */
export const AI_CONSENT_RETRY_MESSAGE = "동의가 아직 반영되지 않았어요. 잠시 후 다시 시도해 주세요.";

/**
 * 화면 쪽 감싸기: call 이 동의 필요를 돌려주면 ask(동의 창)를 띄우고, 동의하면(창이 저장까지 마친 뒤) call 을 한 번 더 부른다.
 * 취소하면 null — 부른 쪽은 아무 일도 없던 것처럼 멈추면 된다.
 * 동의했는데 다시 불러도 동의 필요면 세 번째는 부르지 않고 onStillRequired(안내 띄우기)를 부른 뒤 null.
 */
export async function runWithAiConsent<T>(
  call: () => Promise<T | AiConsentRequired>,
  ask: () => Promise<boolean>,
  onStillRequired?: () => void,
): Promise<T | null> {
  const first = await call();
  if (!isAiConsentRequired(first)) return first;
  if (!(await ask())) return null;
  const second = await call();
  if (!isAiConsentRequired(second)) return second;
  onStillRequired?.();
  return null;
}

/** 개인정보처리방침의 국외 이전 조항(동의 창 "자세히 보기"가 여는 곳). */
export const AI_CONSENT_POLICY_HREF = "/privacy#ai-overseas-transfer";
