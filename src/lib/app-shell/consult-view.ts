/*
  앱 1:1 취업컨설팅 신청(확정안 consulting.tsx, 12/9 10차)의 순수 계산. 화면은 features/app-ui/app-consulting.tsx.
  - 칸은 웹(consulting-request-form)과 같다: 이름 · 연락처 · 상담 채널 넷 · 상담 희망 내용. 채널 값은 서버 액션이 받는 값(phone · video · in_person · chat)
  - 확정안이 더한 "무엇이 궁금하세요?" 칩은 고른 것을 희망 내용(topic) 앞에 한 줄로 붙여 보낸다 — 새 칸 · 새 표 없이 상담원이 그대로 읽는다
  - 서버는 희망 내용이 비면 받지 않는다(submitConsultingRequestAction). 그래서 칩을 하나도 안 고르고 내용도 비면 신청 단추를 잠근다
  - ?about=자격이름(직업진단 결과 "준비하러 가기")이면 "자격증 · 교육" 칩과 "○○ 준비를 상담받고 싶어요." 를 미리 채운다
  테스트: consult-view.test.ts (node --import tsx --test)
*/

export const CONSULT_TOPICS = ["나에게 맞는 직업", "자격증 · 교육", "이력서 · 면접", "받을 수 있는 지원금"] as const;

/** 상담 채널: id 는 서버 액션 · consultation_requests.channel 값, label 은 웹 선택지와 같은 말 */
export const CONSULT_CHANNELS = [
  { id: "phone", label: "전화 상담" },
  { id: "video", label: "화상 상담" },
  { id: "in_person", label: "방문 상담" },
  { id: "chat", label: "채팅 상담" },
] as const;
export type ConsultChannelId = (typeof CONSULT_CHANNELS)[number]["id"];

/** 서버가 받는 희망 내용 최대 길이(웹 폼 maxLength 와 같다) */
export const CONSULT_TOPIC_MAX = 2000;

export function consultChannelLabel(id: string): string {
  return CONSULT_CHANNELS.find((c) => c.id === id)?.label ?? "전화 상담";
}

/** 휴대폰 번호를 끝까지 적었는지(확정안 phoneOk: 010-1234-5678 · 01012345678) */
export function isMobilePhoneTyped(p: string): boolean {
  return /^01\d-?\d{3,4}-?\d{4}$/.test(p.trim());
}

/** 치는 대로 010-1234-5678 꼴로(숫자만 받아 하이픈을 넣는다, 확정안 formatPhone) */
export function formatPhoneTyping(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
}

/** ?about= 로 왔을 때 미리 채울 칩 · 내용. about 이 없거나 비면 빈 값 */
export function consultPrefill(about: string | undefined | null): { topics: string[]; memo: string } {
  const a = (about ?? "").trim().slice(0, 60);
  if (!a) return { topics: [], memo: "" };
  return { topics: ["자격증 · 교육"], memo: `${a} 준비를 상담받고 싶어요. ` };
}

/** 칩 고르기 / 풀기(고른 차례는 칩 목록 차례로 맞춘다) */
export function toggleConsultTopic(list: string[], topic: string): string[] {
  const next = list.includes(topic) ? list.filter((t) => t !== topic) : [...list, topic];
  return CONSULT_TOPICS.filter((t) => next.includes(t));
}

/**
 * 서버로 보낼 희망 내용(topic): 고른 칩을 "궁금한 것: A, B" 한 줄로 앞에 두고, 적은 내용을 아래에.
 * 둘 다 없으면 빈 문자열(신청 단추가 잠겨 있다). 서버 한도를 넘지 않게 자른다.
 */
export function buildConsultTopic(topics: string[], memo: string): string {
  const picked = CONSULT_TOPICS.filter((t) => topics.includes(t));
  const head = picked.length ? `궁금한 것: ${picked.join(", ")}` : "";
  const body = memo.trim();
  return [head, body].filter(Boolean).join("\n\n").slice(0, CONSULT_TOPIC_MAX);
}

/** 신청 단추를 열어도 되는지: 이름 · 휴대폰 번호 · (칩 또는 내용) */
export function consultReady(input: { name: string; phone: string; topics: string[]; memo: string }): boolean {
  return Boolean(input.name.trim()) && input.name.trim().length <= 50 && isMobilePhoneTyped(input.phone) && Boolean(buildConsultTopic(input.topics, input.memo));
}
