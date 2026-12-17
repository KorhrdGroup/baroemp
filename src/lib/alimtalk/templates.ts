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

/*
  12-17 연결: 12-15 에 다시 승인된 템플릿. 등록본의 줄바꿈이 \r\n 이라(알리고 API 로 확인) 그대로 맞춘다.
*/
const appLink = (name: string, link: string): AlimtalkButton => ({ name, linkType: "AL", linkTypeName: "앱링크", linkIos: link, linkAnd: link });
const crlf = (lines: string[]) => lines.join("\r\n");

/** 한국 날짜 · 시각 "2026년 12월 17일 14:05" */
export function kstDateTimeText(at: Date): string {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
  return `${kstDateText(at)} ${time}`;
}

/** UP_0085 새 지원자 안내(사장님) */
export function buildNewApplicant(input: { name: string; jobId: string; jobTitle: string; appliedAt: Date; applicants: number }): AlimtalkTemplateMessage {
  // 이름을 쓸 수 없으면 "사장님"이 되게(뒤에 "님"이 붙는다)
  const safe = safeRecipientName(input.name);
  const name = safe === "회원" ? "사장" : safe;
  const title = templateVar(input.jobTitle, 40);
  const jobId = encodeURIComponent(input.jobId);
  return {
    templateCode: "UP_0085",
    subject: "새 지원자 안내",
    message: crlf([
      "[한평생 바로취업] 새 지원자 안내",
      "",
      `${name}님, 등록하신 채용공고에 새 지원자가 있어 안내드립니다.`,
      "",
      `▶ 공고명 : ${title}`,
      `▶ 지원일시 : ${kstDateTimeText(input.appliedAt)}`,
      `▶ 현재 지원자 : ${Math.max(1, Math.round(input.applicants))}명`,
      "",
      "아래 버튼을 눌러 지원자의 이력서를 확인하실 수 있습니다.",
      "",
      "※ 이 메시지는 사장님께서 공고 등록 시 신청하신 새 지원자 알림에 따라, 등록하신 공고에 지원자가 있을 때마다 발송됩니다.",
    ]),
    buttons: [CHANNEL_ADD, appLink("지원자 보기", `barojob://employer/jobs/${jobId}/applicants`)],
    fallbackSubject: "[한평생 바로취업] 새 지원자",
    fallbackMessage: `"${templateVar(input.jobTitle, 20)}" 공고에 새 지원자가 있어요.\n${SITE}/employer/jobs/${jobId}/applicants`,
  };
}

/** UP_0022 공고 마감 알림(회원이 마감 알림을 신청한 공고) */
export function buildJobDeadline(input: { name: string; jobId: string; jobTitle: string; companyName: string; deadline: Date }): AlimtalkTemplateMessage {
  const name = safeRecipientName(input.name);
  const title = templateVar(input.jobTitle, 40);
  const jobId = encodeURIComponent(input.jobId);
  const date = kstDateText(input.deadline);
  return {
    templateCode: "UP_0022",
    subject: "공고 마감 알림",
    message: crlf([
      "[한평생 바로취업] 공고 마감 알림",
      "",
      `${name}님이 마감 알림을 신청하신 채용공고의 마감일이 다가와 안내드립니다.`,
      "",
      `▶ 공고명 : ${title}`,
      `▶ 기관명 : ${templateVar(input.companyName, 30)}`,
      `▶ 마감일 : ${date}`,
      "",
      "아래 버튼을 눌러 공고 내용을 확인하실 수 있습니다.",
      "",
      "※ 이 메시지는 회원님이 공고에 마감 알림을 신청하신 경우에만 발송됩니다.",
    ]),
    buttons: [CHANNEL_ADD, appLink("공고 바로가기", `barojob://jobs/${jobId}`)],
    fallbackSubject: "[한평생 바로취업] 공고 마감 알림",
    fallbackMessage: `마감 알림을 신청하신 "${templateVar(input.jobTitle, 20)}" 공고가 ${date}에 마감돼요.\n${SITE}/jobs/${jobId}`,
  };
}

/** UP_0032 지원 현황 확인(지원한 뒤 진행 상황 알림을 신청한 공고). 등록된 버튼 링크는 마이페이지다 */
export function buildApplyProgress(input: { name: string; jobTitle: string; companyName: string; appliedAt: Date }): AlimtalkTemplateMessage {
  const name = safeRecipientName(input.name);
  return {
    templateCode: "UP_0032",
    subject: "지원 현황 확인 안내",
    message: crlf([
      "[한평생 바로취업] 지원 현황 확인 안내",
      "",
      `${name}님, 지원 진행 상황 알림을 신청하신 공고의 현황을 안내드립니다.`,
      "",
      `▶ 공고명 : ${templateVar(input.jobTitle, 40)}`,
      `▶ 기관명 : ${templateVar(input.companyName, 30)}`,
      `▶ 지원일 : ${kstDateText(input.appliedAt)}`,
      "",
      "면접이나 합격 소식이 있으면 아래 버튼에서 진행 상황을 기록해 주세요.",
      "",
      "※ 이 메시지는 회원님이 공고에 지원하신 뒤 진행 상황 알림을 신청하신 경우에만 발송됩니다.",
    ]),
    buttons: [CHANNEL_ADD, appLink("지원 현황 보기", "barojob://mypage")],
    fallbackSubject: "[한평생 바로취업] 지원 현황 확인",
    fallbackMessage: `지원하신 "${templateVar(input.jobTitle, 20)}" 소식이 있으신가요? 진행 상황을 기록해 주세요.\n${SITE}/mypage`,
  };
}

/** UP_0017 교육포인트 소멸 예정 안내. lastAt 이 다른 날이면 "~ 까지" 로 적는다 */
export function buildPointExpiry(input: { name: string; expiring: number; firstAt: Date; lastAt: Date; balance: number }): AlimtalkTemplateMessage {
  const name = safeRecipientName(input.name);
  const p = (n: number) => Math.max(0, Math.round(n)).toLocaleString("ko-KR");
  const first = kstDateText(input.firstAt);
  const last = kstDateText(input.lastAt);
  const date = first === last ? first : `${first} ~ ${last}`;
  return {
    templateCode: "UP_0017",
    subject: "교육포인트 소멸 예정 안내",
    message: crlf([
      "[한평생 바로취업] 교육포인트 소멸 예정 안내",
      "",
      `${name}님, 보유하신 교육포인트 중 일부의 사용 기한이 다가와 안내드립니다.`,
      "",
      `▶ 소멸 예정 포인트 : ${p(input.expiring)}P`,
      `▶ 소멸 예정일 : ${date}`,
      `▶ 현재 보유 포인트 : ${p(input.balance)}P`,
      "",
      "아래 버튼을 눌러 포인트 내역을 확인하실 수 있습니다.",
      "",
      "※ 이 메시지는 고객님이 참여한 바로취업 회원 활동 이벤트(가입·희망조건 입력·직업진단 등)로 지급된 교육포인트 안내 메시지입니다.",
    ]),
    buttons: [CHANNEL_ADD, appLink("포인트 확인하기", "barojob://mypage/points")],
    fallbackSubject: "[한평생 바로취업] 교육포인트 소멸 예정",
    fallbackMessage: `교육포인트 ${p(input.expiring)}P가 곧 사라져요(${date}). 바로취업 앱 마이 › 교육포인트에서 확인해 주세요.`,
  };
}
