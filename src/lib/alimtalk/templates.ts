/*
  승인된 정보성 알림톡 템플릿의 본문 · 버튼(12-14 연결). 알림톡은 본문 · 버튼 이름 · 링크가 등록본과 글자 하나까지 같아야 나간다.
  등록 원문은 알리고 API(fetchAligoTemplate)로 12-14 그대로 대조했다. server-only 가 없어 단위 테스트한다(templates.test.ts).
  버튼 2는 앱링크(AL)이고 웹 주소 칸이 비어 승인됐다 → 앱이 없으면 버튼이 열리지 않는다. 그래서 문자 대체 본문에는 웹 주소를 넣는다.
*/

export interface AlimtalkButton {
  name: string;
  linkType: "AC" | "WL" | "AL";
  linkTypeName: string;
  linkMo?: string;
  linkPc?: string;
  linkIos?: string;
  linkAnd?: string;
}

export interface AlimtalkTemplateMessage {
  templateCode: string;
  /** 알리고 subject(관리용, 회원에게는 안 보임) */
  subject: string;
  message: string;
  buttons: AlimtalkButton[];
  /** 알림톡이 안 될 때 대신 가는 문자 */
  fallbackSubject: string;
  fallbackMessage: string;
}

const SITE = "https://www.job24.co.kr";
const CHANNEL_ADD: AlimtalkButton = { name: "채널 추가", linkType: "AC", linkTypeName: "채널 추가" };

/** 변수에 넣을 글: 줄바꿈 · 겹친 빈칸을 한 칸으로, 길면 자르고 "…" */
export function templateVar(value: string | undefined | null, max: number, empty = "-"): string {
  const one = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!one) return empty;
  // 이모지 같은 글자가 반으로 잘리지 않게 글자 단위로 센다
  const chars = Array.from(one);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : one;
}

/**
 * 받는 사람 이름. 비회원도 적는 칸이라 주소 · 연락처처럼 보이는 글이 우리 공식 채널로 나가지 않게 "회원"으로 바꾼다(Opus 리뷰: 피싱 악용).
 * 한글 · 영문 · 띄어쓰기 · 가운뎃점만 남는 짧은 이름만 그대로 쓴다.
 */
export function safeRecipientName(value: string | undefined | null): string {
  const one = String(value ?? "").replace(/\s+/g, " ").trim();
  return /^[가-힣a-zA-Z ·]{1,20}$/.test(one) ? one : "회원";
}

/** 알림톡 · 문자를 받을 수 있는 휴대폰 번호(유선번호는 둘 다 실패하고 요금만 든다) */
export function isMobilePhone(phone: string): boolean {
  return /^01[016789][0-9]{7,8}$/.test(phone);
}

/** 한국 날짜 "2026년 12월 14일" */
export function kstDateText(at: Date): string {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(at).split("-");
  return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}

/** UP_0019 상담 신청 접수 안내 */
export const CONSULT_RECEIPT_TEMPLATE_CODE = process.env.ALIGO_TEMPLATE_CONSULT_RECEIPT || "UP_0019";

/** #{상담주제} 자리: 신청자가 쓴 글 대신 정해진 상담 방식 이름(남의 번호로 아무 글이나 보내는 데 쓰이지 않게 · 민감한 내용이 카카오로 넘어가지 않게) */
export const CONSULT_CHANNEL_TOPIC: Record<string, string> = {
  phone: "전화 상담",
  video: "화상 상담",
  in_person: "방문 상담",
  chat: "채팅 상담",
};

export function buildConsultReceipt(input: { name: string; channel: string; receivedAt: Date }): AlimtalkTemplateMessage {
  const name = safeRecipientName(input.name);
  const topic = CONSULT_CHANNEL_TOPIC[input.channel] ?? "취업 상담";
  const date = kstDateText(input.receivedAt);
  return {
    templateCode: CONSULT_RECEIPT_TEMPLATE_CODE,
    subject: "상담 신청 접수 안내",
    message: [
      "[한평생 바로취업] 상담 신청 접수 안내",
      "",
      `${name}님, 상담 신청이 접수되었습니다.`,
      "",
      `▶ 신청 내용 : ${topic}`,
      `▶ 접수일 : ${date}`,
      "",
      "담당자가 확인 후 남겨주신 연락처로 연락드리겠습니다.",
      "",
      "※ 본 메시지는 회원님이 신청하신 상담의 접수 확인을 위해 발송되었습니다.",
    ].join("\n"),
    buttons: [CHANNEL_ADD, { name: "바로취업 바로가기", linkType: "AL", linkTypeName: "앱링크", linkIos: "barojob://home", linkAnd: "barojob://home" }],
    fallbackSubject: "[한평생 바로취업] 상담 신청 접수",
    fallbackMessage: `${name}님, 상담 신청이 접수되었습니다(${date}). 담당자가 확인 후 연락드리겠습니다.`,
  };
}

/** UP_0030 직업진단 결과 안내 */
export const ASSESSMENT_RESULT_TEMPLATE_CODE = process.env.ALIGO_TEMPLATE_ASSESSMENT_RESULT || "UP_0030";

export function buildAssessmentResult(input: { name: string; occupation: string; score: number; resultId: string }): AlimtalkTemplateMessage {
  const name = safeRecipientName(input.name);
  const occupation = templateVar(input.occupation, 30);
  const score = String(Math.max(0, Math.min(100, Math.round(input.score))));
  const resultId = encodeURIComponent(input.resultId);
  return {
    templateCode: ASSESSMENT_RESULT_TEMPLATE_CODE,
    subject: "직업진단 결과 안내",
    message: [
      "[한평생 바로취업] 직업진단 결과 안내",
      "",
      `${name}님의 직업진단 결과를 보내드립니다.`,
      "",
      `▶ 잘 맞는 직업 : ${occupation}`,
      `▶ 적합도 : ${score}점`,
      "",
      "아래 버튼에서 결과 전체와 맞는 공고를 확인하실 수 있습니다.",
      "",
      "※ 본 메시지는 회원님이 요청하신 직업진단 결과를 보내드리기 위해 발송되었습니다.",
    ].join("\n"),
    buttons: [
      CHANNEL_ADD,
      {
        name: "결과 보기",
        linkType: "AL",
        linkTypeName: "앱링크",
        linkIos: `barojob://assessment/result/${resultId}`,
        linkAnd: `barojob://assessment/result/${resultId}`,
      },
    ],
    fallbackSubject: "[한평생 바로취업] 직업진단 결과",
    fallbackMessage: `${name}님의 직업진단 결과: 잘 맞는 직업 ${occupation}(적합도 ${score}점)\n${SITE}/assessment/result/${resultId}`,
  };
}
