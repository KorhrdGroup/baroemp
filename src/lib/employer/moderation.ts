/**
 * 사장님 공고 게시 전 거르기(애플 1.2 사용자 게시물 대비). 순수 함수 — 서버(createEmployerJob · updateEmployerJob)에서 부른다.
 * 설계: docs/superpowers/specs/2026-12-10-employer-app-mode-mapping.md 4-1
 *
 * - 막기(저장 안 함): 연락처 · 돈 요구 · 불법 · 사기 · 성인 · 유흥
 * - 확인 대기(저장하되 숨김 'pending_review', 관리자 승인 뒤 게시): 성별 · 나이 제한 의심 · 욕설 · 같은 내용 반복
 *   · 불법 의심(현금 수거) · 상호에 걸린 막기 말(상호는 폼에서 못 고치므로 막지 않는다)
 * - 띄어쓰기를 지운 글에서 찾는 것은 연락처 · 돈 규칙뿐이다(띄어 써서 피하기를 잡으려고). 불법 · 성인 규칙은 원문에서 찾는다
 *   (지우면 "배달 1건마다"가 "건마"로, "보도 방역"이 "보도방"으로 읽혀 정상 공고가 막힌다).
 *
 * 정상 공고가 헛걸리지 않는 것이 더 중요하다(헛걸리면 사장님이 공고를 못 올린다). 그래서 낱말 하나만으로 막지 않고
 * "돈을 내야 한다"처럼 요구하는 말이 붙을 때만 막는다(예: "교육비 지원"은 통과, "교육비 본인 부담"은 막기).
 */

export type ModerationField =
  | "title"
  | "description"
  | "preferred"
  | "workDays"
  | "workHours"
  | "contactName"
  | "businessName"
  /** 대표자 이름: 사업자 다시 확인(reverifyBusiness)에서만 쓴다. 공고 저장에는 넣지 않는다. */
  | "representativeName"
  /** 근무지 주소: 연락처 규칙만 본다(주소에 전화번호 · 링크를 끼워 넣는 것 막기). */
  | "address"
  /** 상세 주소(동 · 호수 · 층): 사장님이 직접 쓰는 칸이라 글 칸과 같은 규칙을 모두 본다(0122). */
  | "addressDetail";

export type ModerationBlockKind = "contact" | "money" | "illegal" | "adult";
export type ModerationReviewKind = "discrimination" | "profanity" | "repetition" | "suspicious";

export interface ModerationHit<K extends string = string> {
  field: ModerationField;
  kind: K;
  /** 걸린 말(관리자 확인용 · 사장님 안내용) */
  match: string;
}

export interface ModerationResult {
  blocked: ModerationHit<ModerationBlockKind>[];
  review: ModerationHit<ModerationReviewKind>[];
  /** 막힌 칸마다 쉬운 말 오류 하나(칸 아래에 보여 준다). */
  errors: Partial<Record<ModerationField, string>>;
  /** 확인 대기 사유. jobs.moderation_flags 에 그대로 넣는다. 예: "discrimination:description:남자만" */
  flags: string[];
}

export const MODERATION_BLOCK_MESSAGES: Record<ModerationBlockKind, string> = {
  contact: "공고에는 연락처를 적을 수 없어요. 지원은 바로 지원으로 받아요.",
  money: "구직자에게 돈(교육비 · 보증금 · 물품 구매 · 통장 대여 · 대출 등)을 요구하는 공고는 올릴 수 없어요.",
  illegal: "불법이 의심되는 일(현금 수거 · 대리 입금 · 환전 · 고액 보장 등)은 올릴 수 없어요.",
  adult: "성인 · 유흥 업소 일자리는 올릴 수 없어요.",
};

export const MODERATION_REVIEW_LABELS: Record<ModerationReviewKind, string> = {
  discrimination: "성별 · 나이 제한 의심",
  profanity: "욕설",
  repetition: "같은 내용 반복",
  suspicious: "불법 · 유해 의심",
};

/* ── 막기 ─────────────────────────────────────────────────────────── */

/** 연락처. 원문(띄어쓰기 · 붙임표 그대로)에서 찾는다. */
const CONTACT_RAW: RegExp[] = [
  // 휴대폰: 010-1234-5678 · 010 1234 5678 · 010.1234.5678 · (010)1234-5678
  /(?<!\d)\(?01[016789]\)?[\s.\-)]*\d{3,4}[\s.\-]*\d{4}(?!\d)/,
  // 지역 · 인터넷 전화: 02-123-4567 · 031-1234-5678 · 070-1234-5678 (붙임표 · 점 · 띄어쓰기로 나눈 것만)
  /(?<!\d)\(?0(?:2|[3-6][1-5]|70|50\d)\)?[\s.\-)]+\d{3,4}[\s.\-]+\d{4}(?!\d)/,
  // 대표 번호: 1588-1234 · 1600 1234
  /(?<!\d)1[5-9]\d{2}[\s\-]\d{4}(?!\d)/,
  // 이메일. "boss@naver . com"처럼 점 앞뒤를 띄운 것도.
  /[a-z0-9._%+\-]+\s*@\s*[a-z0-9\-]+(?:\s*\.\s*[a-z0-9\-]+)*\s*\.\s*[a-z]{2,}/i,
  // 바깥 링크: http(s) · www · 실제로 쓰이는 끝말(TLD)을 단 주소만. "ASP.NET" 같은 기술 이름은 통과.
  /https?:\/\//i,
  /(?<![a-z0-9])www\.[a-z0-9\-]+/i,
  /(?<![a-z0-9@.])(?!(?:asp|ado|vb)\.net(?![a-z]))[a-z0-9\-]{2,}\.(?:com|net|org|kr|co\.kr|me|io|ly|link|site|shop|xyz|kakao\.com)(?![a-z])/i,
  // 점 앞뒤를 띄운 주소: "baro . co . kr" · "shop . com". 흔한 끝말(com · org · kr)만 본다
  // (net 은 "Spring .NET · C# .NET" 같은 기술 이름과 겹쳐 뺀다).
  /(?<![a-z0-9@.])[a-z0-9\-]{2,}(?:\s*\.\s*(?:co|or|go|ne|ac))?\s+\.\s*(?:com|org|kr)(?![a-z])/i,
  /(?<![a-z0-9@.])[a-z0-9\-]{2,}(?:\s*\.\s*(?:co|or|go|ne|ac))?\.\s+(?:com|org|kr)(?![a-z])/i,
  /t\.me\//i,
  // 아이디 알려 주기: "아이디: abc123", "ID : barojob"
  /(?:아이디|(?<![a-z])id)\s*[:：]\s*[a-z0-9_.\-]{3,}/i,
  // 카톡 · 카카오 · ㅋㅌ 뒤 아이디: "카톡: boss1234" · "카톡 문의 boss123" · "ㅋㅌ boss1234".
  // 쌍점이 있거나, 문의 · 연락 같은 말이 앞에 있거나, 아이디에 숫자가 섞일 때만("카톡 chatbot 개발" · "카카오 API"는 통과).
  /(?:카카오톡|카\s?톡|카카오|ㅋ[\s.·\-_*]*ㅌ|katalk|kakao(?:talk)?)\s*(?:아이디|id)?\s*(?:[:：]\s*@?[a-z0-9][a-z0-9_.\-]{2,}|(?:으로\s*|로\s*)?(?:문의|연락|추가|친추|친구|검색|아이디|id)\s*[:：]?\s*@?[a-z0-9][a-z0-9_.\-]{2,}|@?(?=[a-z_.\-]*\d)(?=[0-9_.\-]*[a-z])[a-z0-9_.\-]{4,}|@?(?=[a-z0-9.\-]*_)(?=[0-9_.\-]*[a-z])[a-z0-9_.\-]{4,})(?![a-z0-9])/i,
];

/** 띄어쓰기 · 점 · 붙임표를 지운 글(예: "오 픈 채 팅", "텔.레.그.램")에서 찾는 연락처 말. */
const CONTACT_SQUASHED: RegExp[] = [
  // 카톡 · 위챗으로 연락하라는 말(카톡 상담 "업무" · "카톡 아이디어"는 통과)
  /(?:카톡|카카오톡|kakao|katalk|위챗|wechat)(?:아이디(?!어)|id|친구추가|으로연락|으로문의|주세요|주시면|남겨|연락주|문의주)/i,
  // 공일공-일이삼사 같은 한글 숫자 전화번호
  /공일공/,
  // 휴대폰 번호를 띄어쓰기 · 밑줄 · 빗금 · 대시류로 쪼갠 것: "0 1 0 - 1 2 3 4 - 5 6 7 8" · "010_1234_5678" · "010ㅡ1234ㅡ5678"
  /(?<!\d)01[016789]\d{7,8}(?!\d)/,
];

/**
 * 오픈채팅 · 텔레그램(띄어쓰기를 지운 글에서 찾는다). 바로 뒤에 일 이름(상담원 · 운영 · 개발 · 봇 · 대행 · 관리)이 붙으면
 * "오픈채팅 상담원 · 텔레그램 봇 개발자" 같은 직무일 수 있어 막지 않고 확인 대기로 돌린다.
 */
const MESSENGER = /오픈(?:채팅|챗|카톡|톡)|openkakao|텔레그램|텔레그렘|텔레그롬|telegram/gi;
const MESSENGER_WORK = /^방?(?:상담원|운영|개발|봇|bot|대행|관리)/i;
/** "텔레그램 사용 가능자 우대"처럼 메신저를 쓸 줄 아는지 묻는 말은 연락 수단이 아니라 통과. */
const MESSENGER_SKILL = /^(?:앱)?(?:사용|활용)(?:가능|능숙|경험|하실수|할수|하시는|에익숙)/;

/** 띄어쓰기 · 문장부호 사이에 끼워도 잡는 낱말 틀("라 인 아이디", "라.인.ID"). */
const SEP = "[\\s.·•‧ㆍ\\-_*/\\\\|,'\"`~!?()\\[\\]{}<>]*";
const loose = (word: string) => [...word].join(SEP);
/** 라인 아이디. 앞에 한글이 붙은 "라인"(온라인 · 생산라인)과 "아이디어"는 통과. 원문에서 찾는다. */
const LINE_ID = new RegExp(`(?<![가-힣])${loose("라인")}${SEP}(?:${loose("아이디")}(?!${SEP}어)|${loose("id")}(?![a-z])(?!${SEP}(?:카드|card|발급|인증|태그))|${loose("친구추가")})`, "i");
/** 글에 아이디처럼 보이는 말이 있을 때 쓰는 라인 아이디 틀("라인 ID 카드 발급 / 라인 boss1234"는 카드 예외를 쓰지 않는다). */
const LINE_ID_STRICT = new RegExp(`(?<![가-힣])${loose("라인")}${SEP}(?:${loose("아이디")}(?!${SEP}어)|${loose("id")}(?![a-z])|${loose("친구추가")})`, "i");
/**
 * 아이디처럼 보이는 말: "@boss" · 숫자 섞인 영문 "boss1234" · 밑줄 · 점 섞인 영문 "boss_job" · "아이디 boss".
 * 이 말이 글에 있으면 메신저 · 라인 아이디의 헛걸림 예외("텔레그램 사용 가능자" · "라인 ID 카드")를 쓰지 않는다.
 * ("엑셀 2016"처럼 숫자만인 말은 아이디가 아니다.)
 */
const ID_LIKE: RegExp[] = [
  /@\s*[a-z0-9_][a-z0-9_.\-]{1,}/i,
  // "COVID-19 · ISO-9001"처럼 영문-숫자 꼴은 아이디로 보지 않는다.
  /(?<![a-z0-9_.\-])(?![a-z]+-\d+(?![a-z0-9_.\-]))(?=[a-z0-9_.\-]*[a-z])(?=[a-z_.\-]*\d)[a-z0-9_.\-]{4,}(?![a-z0-9_.\-])/i,
  /(?<![a-z0-9])[a-z][a-z0-9]*[_][a-z0-9_]+/i,
  /(?:아이디|(?<![a-z])id)\s*[:：]?\s*(?!card)[a-z][a-z0-9_.\-]{2,}/i,
];

/**
 * 돈 요구 ① 비용 낱말. 띄어쓰기를 지운 글에서 찾되, 같은 문장(줄바꿈 · 마침표 전)에 "지급 · 지원 · 무료 · 회사 부담" 같은
 * 혜택 말이 있으면 혜택 안내로 보고 통과시킨다("교육비, 경조사비, 중식 지원", "수일 교육비 30,000원(4일 지급)").
 * 다만 비용 낱말이 있는 쉼표 마디 안에 "본인 부담 · 내야 · 입금" 같은 요구 말이 있으면 혜택 말이 있어도 막는다.
 */
const MONEY_FEE: RegExp[] = [
  /교육비|교재비|훈련비|연수비/,
  /보증금|예치금/,
  /등록비|가입비|입회비/,
  // "해외 제품 구매 후 검수"는 구매를 요구하는 말이 아니라 통과. "구매 후 출근 · 교육"은 막는다.
  /(?:물품|제품|물건|교재|유니폼|장비|키트|재료)(?:을|를)?(?:직접|먼저|미리)?(?:구매|구입)(?:해야|하셔야|필수|조건|하신분|비용|후(?:근무|출근|교육|시작))/,
  // "구매 조건"은 구직자에게 요구할 때만("구매 조건으로 채용"). "구매 조건 상담 · 원두 구매 조건 협상"은 통과.
  /(?:구매|구입)(?:필수|조건(?:으로|이|부|하에)?(?:채용|입사|근무|출근|합격|가능|지원|있|필수))/,
];
/**
 * 비용 낱말 뒤에 업무 말이 오면 일 설명이다("수강료 · 교재비 수납", "보증금 · 월세 계약 서류 정리", "보증금 반환 소송 사무").
 * 띄어쓰기를 지운 마디에서 이 부분을 지운 뒤 돈 요구를 찾는다. "보증금 계약 후 출근 · 보증금 반환 불가"는 업무가 아니라 지우지 않는다.
 */
/**
 * 업무 말 뒤에 덧붙는 말. 예외를 판단할 때 이 꼬리까지 넘겨 본다 — "결제(?:확인)?"의 꼬리를 빼고 "결제"만 업무 말로 보면
 * 뒤의 "확인 후 출근"이 "후"로 시작하지 않아 예외가 열리던 구멍("교육비 결제 확인 후 출근", "가입비 결제 처리 완료 후 출근").
 */
const MONEY_WORK_TAIL = "(?:안내|관리|확인|처리|완료|진행|접수)*";
const MONEY_WORK = new RegExp(
  String.raw`(?:교육비|교재비|훈련비|연수비|수강료|보증금|예치금|등록비|가입비|입회비)(?:교육비|교재비|훈련비|연수비|수강료|보증금|예치금|등록비|가입비|입회비|월세|관리비|및|과|와|등)*(?:수납|납부(?:안내|관리|확인)|결제(?:안내|관리|확인|처리)?|입금확인|안내|상담|문의|처리|응대|반환|환불|계약|서류|정산|청구업무|관리(?:업무|담당|보조))(?!${MONEY_WORK_TAIL}(?:후|시(?!스)|안(?:됨|되|돼|함|해)|불가|하셔|해야|필수|조건|되면|되시면|하시면|하면))`,
  "g",
);
/**
 * 업무 말로 비용 낱말을 지운 문장에 이 말이 남아 있으면 확인 대기(뚜렷한 요구는 아래 MONEY_WORK_HARD 로 막기)(업무 말을 앞에 붙여 요구를 숨기는 것:
 * "보증금 안내: 50만원 송금 후 출근", "등록비 문의 주시면 30만원 계좌로 보내주세요", "교육비 응대 30만원 결제 필수").
 * "교육비 입금 확인 · 수납(현금 · 카드) · 자동이체 관리"처럼 업무에 흔한 꼴은 뺀다.
 */
const MONEY_WORK_RISK =
  /송금|(?<!자동)이체|(?<!가상)계좌(?:로|에|이체|입금|송금|번호)|보내(?:주|셔|시면|면|야)|입금(?!확인|내역|대조|관리|처리|업무)|(?:현금|돈|원)(?:을|를)?지참|지참(?:필수|하셔야|해야|후)|준비(?:해|하셔|하여|필수)|결제(?:필수|하셔야|해야|후|하시면|하면|해주)|후(?:근무|출근|교육|채용|입사|투입|합격|시작)|(?:급여|월급|임금|첫달)(?:에서)?(?:차감|공제)|개인(?:구매|구입)/;
/**
 * 업무 말로 비용 낱말을 지운 문장에 이 말이 있으면 막는다(뚜렷한 요구 — 송금 · 보내 주세요 · 이체/결제 필수 · ○○ 후 출근 등).
 * 그 밖의 위험 말(MONEY_WORK_RISK) · 금액만 남은 것은 학원 · 부동산 사무 공고에 흔해서 확인 대기로 둔다.
 */
const MONEY_WORK_HARD =
  /송금(?!처리|업무|관리|내역|확인)|(?:이체|입금|결제|지참|준비|송금)(?:을|를)?(?:필수|하셔야|해야|후(?:근무|출근|교육|채용|입사|투입|합격|시작))|(?<!면접)후(?:근무|출근|투입|입사|합격)|(?:현금|돈|원)(?:을|를)?(?:현금)?(?:으로)?지참|\d+(?:만|천)?원(?:을|를)?(?:현금으로)?준비|(?:급여|월급|임금|첫달)(?:에서)?(?:차감|공제)|개인(?:구매|구입)/;
/** 보내 주세요 · 내주세요: 같은 문장에 돈 말(계좌 · 금액 · 현금 · 입금)이 있을 때만 막는다("이력서는 문자로 보내주세요"는 막지 않음). */
const MONEY_WORK_SEND = /보내(?:주|줘|셔|시면|면|야)|(?<!안)내(?:주세요|주셔야|주시면|줘야)/;
const MONEY_WORK_CASH = /계좌|현금|송금|(?<!자동)이체|입금(?!확인|내역|대조|관리|처리|업무|정리|체크)/;
/** 금액(업무 말로 지운 문장에서). "시급 10,320원 · 월급 250만원"처럼 급여 말 뒤 금액은 뺀다. 같은 문장에 혜택 말이 있으면 통과. */
const MONEY_AMOUNT =
  /(?<!(?:시급|시간당|일급|일당|주급|월급|월|연봉|급여|기본급|수당|건당|성과급|인센티브)[:：]?(?:약|최소|최대|평균)?)(?<!\d)(?:\d+(?:만|천)?원|\d*만원)/;

/** 혜택 말(같은 문장 안). "30,000원"의 "0원"은 혜택이 아니므로 앞에 숫자가 없을 때만. "지원자 · 지원하기"는 혜택이 아님. */
const MONEY_BENEFIT =
  /지급|국비|환급|(?<!\d)0원|무료|부담없|회사부담|회사에서(?:부담|냅|내|지급)|회사가(?:부담|냅|내|지급)|전액회사|지원(?!자|서|하|해|방법|바랍|시|요령)|없음|없어요|없습니다|없이|면제|제공/;
/** 업무 말로 지운 비용 낱말이 있는 문장에서, 다른 마디에 있어도 막는 뚜렷한 요구 말("교육비 안내, 30만원 본인 부담"). */
const MONEY_DEMAND_STRONG =
  /본인부담|개인부담|자부담|자비로|자비부담|(?<!회사에서|회사가|회사측에서)(?:내셔야|내야)|입금(?:해야|하셔야)|선납|\d+(?:만|천)?원(?:필요|입금|납부)/;
/** 요구 말(비용 낱말과 같은 쉼표 마디 안). */
const MONEY_DEMAND = /본인부담|개인부담|자부담|자비로|자비부담|(?<!회사에서|회사가|회사측에서)(?:내셔야|내야|내고|내시면)|납부|입금(?:해야|하셔야|하시면|하면|해주|후)|선납|청구|\d+(?:만|천)?원필요/;

/** 돈 요구 ② 혜택 말과 상관없이 막는 것(선입금 · 통장 대여 · 대출 · 명의 대여 등). 띄어쓰기를 지운 글에서 찾는다. */
const MONEY_HARD: RegExp[] = [
  // "우선 납품 · 우선 결제"는 통과
  /(?<!우)선입금|(?<!우)선납(?!품)|입금후(?:근무|출근|교육)/,
  // 선결제는 구직자에게 요구할 때만("선결제 후 출근"). "선결제 주문 처리 · 선결제 쿠폰 관리"는 통과.
  // 사이에 업무 말 · 조사가 끼어도 잡는다("선결제 안내 후 근무 · 선결제 완료되면 출근 · 선결제하고 출근 · 선결제 시 출근 가능").
  /(?<!우)선결제(?:를|을|가|이)?(?:안내|확인|처리|완료|진행|입금|이체)*(?:(?:후|되면|되시면|하시면|하면|하고|시|해야|하셔야)(?:바로)?(?:근무|출근|채용|입사|교육|시작|합격|업무|투입)|해야|하셔야|하시면|필수|조건|필요)/,
  /수수료(?:를|을)?(?:먼저|미리|선입금|선납|선결제)/,
  /통장(?:을|를)?(?:대여|양도|빌려|매매|임대|판매|넘겨|보내)/,
  /체크카드(?:를|을)?(?:대여|양도|빌려|매매|임대|판매|넘겨|보내|맡)/,
  /대포통장/,
  /작업대출|대출(?:을|를)?(?:받아|받으|받고|받으셔|필요|해야|알선)/,
  /명의(?:를|을)?(?:대여|빌려|양도|제공)/,
  /유심(?:을|를)?(?:대여|개통해|넘겨)/,
];

/** 불법 · 사기. 원문(띄어쓰기 그대로)에서 찾는다 — 붙이면 "전달 책임자"가 "전달책"으로 읽혀서. */
const ILLEGAL: RegExp[] = [
  /현금\s*(?:을|를)?\s*(?:수거|전달)\s*(?:알바|아르바이트|대행|책|요원|기사)/,
  /현금\s*(?:을|를)?\s*받아\s*(?:서)?\s*전달/,
  /(?:수거|전달|인출|모집|송금)\s*책(?![임자상])/,
  /대리\s*(?:입금|송금|출금|이체|인출)/,
  /(?:코인|가상\s*화폐|가상\s*자산|상품권|칩)\s*환전/,
  /환전\s*(?:알바|아르바이트|대행|작업|수당)/,
  /고액\s*(?:알바|아르바이트|보장|수당\s*보장|일당\s*보장)/,
  /고수익\s*(?:보장|알바|아르바이트)/,
  /(?:불법|사설)\s*(?:토토|도박|카지노|스포츠)/,
];
/**
 * 불법 의심(확인 대기). "현금 수거 및 정산(매장 마감)"처럼 정상 업무와 수거책을 글만으로 가르기 어려운 말은
 * 막지 않고 관리자가 본다(현금 수거 "알바 · 대행 · 책"은 위에서 막는다).
 */
const ILLEGAL_SUSPECT: RegExp[] = [/현금\s*(?:을|를)?\s*(?:수거|전달)/];

/*
 * 성인 · 유흥. 원문에서 찾는다(띄어쓰기를 지우면 "배달 1건마다 · 물건 마감"이 "건마"로, "보도 방역"이 "보도방"으로 읽혀서).
 * - ADULT_ANY: 다른 낱말 안에 들어갈 일이 없는 말은 어디에 붙어 있어도 막는다("유흥업소 · 강남유흥주점").
 * - ADULT_WORD: 짧아서 다른 낱말과 겹치는 말은 앞뒤에 한글 · 숫자가 붙지 않은 따로 선 낱말일 때만 막는다
 *   ("(주)대건마케팅 · 성인 알바생 · 조건 만남의광장 · 19 금 휴무"는 통과).
 * ("주방 도우미" · "가사 도우미" 같은 말은 통과)
 */
const ADULT_ANY: RegExp[] = [
  // "유흥 없는 건전한 매장" · "유흥가 인근 매장"(위치 설명)은 여기서 빠진다. 다만 같은 문장에 위험한 말(룸 · 2차 · 도우미 ·
  // 가능 · 텐프로 …)이 같이 있으면 아래 adultIn 이 확인 대기로 올린다. "유흥가에서 · 유흥가와"는 예외가 아니다.
  /유흥(?!\s*(?:없|아님|아닌|금지|X|x|×)|가\s*(?:인근|근처|주변|부근|옆|아님|아닌|없))/,
  /룸\s*(?:살롱|싸롱)|텐프로|하이퍼블릭|단란주점|키스방|오피방|휴게텔|풀싸롱|접대부|술시중|애인대행/,
];
const ALONE_BEFORE = "(?<![가-힣0-9])";
const ALONE_AFTER = "(?![가-힣0-9])";
const ADULT_WORD_SOURCES = [
  "노래\\s*(?:방|빠|클럽)\\s*도우미",
  // "룸 도우미"(유흥 룸). "스터디룸 도우미"는 앞에 한글이 붙어 통과.
  "룸\\s*도우미",
  "보도\\s*방",
  "건\\s*마",
  "룸빵|쩜오|대딸|가라오케|야간\\s*업소",
  "조건\\s*만남",
  "스폰서?\\s*(?:알바|구함|모집)",
  "성인\\s*(?:방송|채팅|업소|알바)",
  // "19 금 휴무"(19일 금요일)는 통과 — 붙여 쓴 "19금"만.
  "19금",
];
// 바로 뒤가 "아님 · 없음 · 금지"면 막지 않는다("노래방 도우미 아님"). 다만 통과도 아니고 확인 대기로 둔다(ADULT_WORD_LOOSE).
const ADULT_WORD: RegExp[] = ADULT_WORD_SOURCES.map(
  (src) => new RegExp(`${ALONE_BEFORE}(?:${src})${ALONE_AFTER}(?!\\s*(?:아님|아닙|아니|없|금지|X(?![a-z])|x(?![a-z])|×))`, "i"),
);
/** 아니라는 말을 붙여 빠진 성인 말("건마 아님 · 19금 아님 · 노래방 도우미 아님 맞음")은 확인 대기. */
const ADULT_WORD_LOOSE: RegExp[] = ADULT_WORD_SOURCES.map((src) => new RegExp(`${ALONE_BEFORE}(?:${src})${ALONE_AFTER}`, "i"));
/** "유흥 없음 · 유흥가 인근"과 같은 문장에 있으면 확인 대기로 올리는 위험한 말. */
const ADULT_RISKY =
  /(?<![가-힣])룸|2\s*차|도우미|(?:출근|당일|술)\s*가능|텐\s*프로|접대|아가씨|맞음|사실|진짜|주대|양주|초이스|(?<![a-z])tc(?![a-z])|티씨|쩜오|하이퍼|출근비|외모/i;
/** 성인 말이 예외(아님 · 인근)로 빠졌어도 같은 글에 이 말이 있으면 막는다("노래방 도우미 아님 룸 가능", "유흥 금지 (2차 가능)"). */
const ADULT_ESCALATE = /(?<![가-힣0-9])2\s*차\s*(?:가능|ok|오케이|있)|(?<![가-힣])룸\s*(?:가능|ok|오케이)/i;

/* ── 확인 대기 ──────────────────────────────────────────────────── */

/** 성별 · 나이 제한 의심. 원문(띄어쓰기 그대로)에서 찾는다. "중장년 우대" · "나이 무관" · "만 18세 이상"은 통과. */
const DISCRIMINATION: RegExp[] = [
  // 남자만 · 여성 우대 · 여직원 구함 · 남성 모집 …
  /(?<![가-힣])(?:남|여)(?:자|성|직원|사원)\s*(?:만|우대|선호|구함|구해요|구합니다|모집|채용|only)/,
  /(?<![가-힣])(?:남|여)\s*\d+\s*명/,
  /아가씨|미혼\s*(?:여성|남성|만|우대)|기혼\s*(?:여성|남성)?\s*(?:만|불가|우대)/,
  // 나이 위쪽 제한: 45세 이하 · 39세 미만 · 50세까지 (만 18 · 19세 미만은 청소년 보호라 통과)
  /(?<!\d)(?:[2-9]\d)\s*세\s*(?:이하|미만|까지|이전)/,
  /(?<!\d)[1-9]\d\s*(?:세)?\s*[~\-]\s*[2-9]\d\s*세/,
  /(?<!\d)(?:\d{2})\s*년생\s*(?:이후|이상|까지|부터)/,
  // 20 · 30 · 40대만 / 30대 우대 (50 · 60대 우대는 중장년 우대라 통과)
  // "30대 초반 매니저와 함께 근무"처럼 동료를 그리는 말은 통과("30대 초반 우대 · 30대 초반만"은 확인 대기).
  /(?<!\d)[1-4]0\s*대\s*(?:만|까지|우대|선호|구함|모집|이하|(?:초반|중반|후반)(?!\s*(?:의\s*)?(?:매니저|직원|사장|점장|실장|팀장|동료|선배|스태프|크루|사원|선생)(?:님)?(?:들)?\s*(?:와|과|이랑|하고|함께))|여성|남성)/,
  /젊은\s*(?:분(?!위기)|사람|직원|친구|여성|남성|층)|어린\s*(?:분|친구|직원)/,
  // "나이 제한 없음 · 나이제한 없이 누구나 · 나이 제한 X"는 통과
  /나이\s*(?:제한(?!\s*(?:없|무|X|x|×))|많으신\s*분\s*(?:불가|사절))/,
];

/** 욕설. 원문(띄어쓰기 그대로)에서 찾는다 — 붙여 쓰면 "보존 나중에"가 "존나"로 읽혀서. "시발점 · 시발역"은 통과. */
const PROFANITY: RegExp[] = [
  /씨발|씨빨|ㅆㅂ|ㅅㅂ|시발(?!점|역|택시)|시바알/,
  /병신|ㅂㅅ|븅신|빙신/,
  /개새끼|개새기|개색기|개쌔끼|새끼야|좆|존나|지랄|ㅈㄹ|닥쳐|미친놈|미친년|엿먹/,
];

function squash(text: string): string {
  // 띄어쓰기 · 문장부호를 지워 "교 육 비" · "텔.레.그.램" 같은 피하기를 잡는다.
  // 대시류(ㅡ · – · — · ― · ‐ · − · ー)도 지운다("010ㅡ1234ㅡ5678").
  return text.toLowerCase().replace(/[\s.·•‧ㆍ\-_*/\\|,'"`~!?()[\]{}<>ㅡ‐‑‒–—―−ー]+/g, "");
}

/** 같은 내용 반복: 같은 글자 10번 · 같은 낱말 5번 연속 · 같은 줄 3번. */
function findRepetition(text: string): string | null {
  // 글자 · 숫자만 본다("----------" 같은 구분선은 통과).
  const ch = /([\p{L}\p{N}])\1{9,}/u.exec(text.replace(/\s+/g, ""));
  if (ch) return ch[0].slice(0, 12);
  const words = text.split(/[\s,·]+/).filter((w) => w.length >= 2);
  let run = 1;
  for (let i = 1; i < words.length; i++) {
    run = words[i] === words[i - 1] ? run + 1 : 1;
    if (run >= 5) return `${words[i]} ×${run}`;
  }
  const lines = new Map<string, number>();
  for (const line of text.split(/\n+/)) {
    const key = line.trim();
    // 글자가 하나도 없는 줄("====", "1.", "---")은 구분선 · 번호라 반복으로 보지 않는다.
    if (key.length < 4 || !/\p{L}/u.test(key)) continue;
    const n = (lines.get(key) ?? 0) + 1;
    lines.set(key, n);
    if (n >= 3) return key.slice(0, 30);
  }
  return null;
}

function firstMatch(patterns: RegExp[], text: string): string | null {
  for (const p of patterns) {
    const m = p.exec(text);
    if (m) return m[0];
  }
  return null;
}

/** 문장(줄바꿈 · 마침표 · 물음표 · 느낌표 · 쌍반점으로 나눔). "1.5" · "ASP.NET"처럼 마침표 뒤에 숫자가 오면 나누지 않는다. */
function sentences(text: string): string[] {
  return text.split(/\n|[.!?;。](?!\d)/).filter((t) => t.trim());
}

/** 쉼표 마디. "30,000원"처럼 쉼표 뒤가 숫자면 나누지 않는다. */
function clauses(sentence: string): string[] {
  return sentence.split(/[,，、](?!\d)/);
}

/** 돈 요구 찾기. block: 막을 걸린 말, suspect: 확인 대기로 둘 걸린 말(업무 말 문장에 금액 · 위험 말만 남은 것). */
function findMoney(raw: string): { block: string | null; suspect: string | null } {
  const hard = firstMatch(MONEY_HARD, squash(raw));
  if (hard) return { block: hard, suspect: null };
  const suspects: string[] = [];
  for (const sentence of sentences(raw)) {
    let fee: string | null = null;
    let sentenceWorkFee: string | null = null;
    let strongDemand = false;
    let stripped = "";
    for (const clause of clauses(sentence)) {
      let workFee: string | null = null;
      const sq = squash(clause).replace(MONEY_WORK, (w) => {
        workFee ??= w;
        return " ";
      });
      stripped += ` ${sq}`;
      sentenceWorkFee ??= workFee;
      if (MONEY_DEMAND_STRONG.test(sq)) strongDemand = true;
      const m = firstMatch(MONEY_FEE, sq);
      // 업무 말로 지운 비용 낱말이라도 같은 마디에 요구 말이 남아 있으면 막는다("교육비 안내: 30만원 본인 부담").
      if (!m) {
        if (workFee && MONEY_DEMAND.test(sq)) return { block: workFee, suspect: null };
        continue;
      }
      // 비용 낱말과 같은 마디에 요구 말이 있으면 혜택 말이 있어도 막는다("교육비 30만원 본인 부담, 식대 지원").
      if (MONEY_DEMAND.test(sq)) return { block: m, suspect: null };
      fee ??= m;
    }
    if (sentenceWorkFee && strongDemand) return { block: sentenceWorkFee, suspect: null };
    // 업무 말 예외는 "막기 → 통과"가 아니다: 뚜렷한 요구(송금 · 보내 주세요 · ○○ 필수 · 후 출근)는 막고,
    // 계좌 · 입금 · 금액 같은 말만 남았으면 학원 · 부동산 사무 공고일 수 있어 확인 대기.
    if (sentenceWorkFee && (MONEY_WORK_HARD.test(stripped) || (MONEY_WORK_SEND.test(stripped) && (MONEY_WORK_CASH.test(stripped) || (MONEY_AMOUNT.test(stripped) && !MONEY_BENEFIT.test(stripped)))))) {
      return { block: sentenceWorkFee, suspect: null };
    }
    if (sentenceWorkFee) {
      // 사유에 실제로 걸린 말(위험 말 · 금액 모두)까지 남긴다 — 승인 뒤 금액 · 요구 말만 바꾸거나 문장을 덧붙이면
      // 다른 사유가 되어 다시 확인 대기.
      const amount = MONEY_BENEFIT.test(stripped) ? undefined : MONEY_AMOUNT.exec(stripped)?.[0];
      // 걸린 위험 말을 모두 남긴다. "보내 주세요"는 돈 말(계좌 · 금액 등)이 같이 있을 때만("이력서 보내주세요"는 뺌).
      const cash = MONEY_WORK_CASH.test(stripped) || Boolean(amount);
      const risk =
        [...stripped.matchAll(new RegExp(MONEY_WORK_RISK.source, "g"))]
          .map((x) => x[0])
          .filter((w) => cash || !MONEY_WORK_SEND.test(w))
          .join(" · ") || undefined;
      if (risk || amount) suspects.push([sentenceWorkFee, risk, amount].filter(Boolean).join(" · "));
    }
    if (fee && !MONEY_BENEFIT.test(squash(sentence))) return { block: fee, suspect: null };
  }
  return { block: null, suspect: suspects.length ? suspects.join(" / ") : null };
}

/** 확인 대기 사유를 같은 순서 · 같은 꼴로 줄인 요약값. 알림 중복 막기 키에 쓴다(걸린 말이 바뀌면 다시 알린다). */
export function moderationFlagsDigest(flags: readonly string[]): string {
  let h = 5381;
  for (const ch of [...new Set(flags)].sort().join("\n")) h = ((h * 33) ^ (ch.codePointAt(0) ?? 0)) >>> 0;
  return h.toString(36);
}

/**
 * 관리자가 이미 승인한 걸린 말로 덮이는지. 새로 걸린 말이 모두 승인된 것 안에 있으면 다시 숨기지 않는다
 * (승인 뒤 사장님이 다른 칸만 고쳤는데 같은 말로 또 확인 대기가 되지 않게). 걸린 말이 없으면 true.
 */
export function isCoveredByApproval(flags: readonly string[], approved: readonly string[] | null | undefined): boolean {
  const ok = new Set(approved ?? []);
  return flags.every((f) => ok.has(f));
}

/** 공고 글 칸. 주소 · 대표자는 연락처 규칙만 보고(아래 따로), 상호는 막지 않고 확인 대기만 한다. */
const TEXT_FIELDS: ModerationField[] = ["title", "description", "preferred", "workDays", "workHours", "contactName", "addressDetail", "businessName"];

/** 오픈채팅 · 텔레그램: 막을 것(연락 수단)과 확인 대기할 것(뒤에 직무 말)을 나눈다. */
function messengerIn(raw: string, idLike: boolean): { block: string | null; work: string | null } {
  const sq = squash(raw);
  let block: string | null = null;
  let work: string | null = null;
  for (const m of sq.matchAll(MESSENGER)) {
    const after = sq.slice((m.index ?? 0) + m[0].length);
    // 아이디처럼 보이는 말이 같이 있으면 "사용 가능" 예외를 쓰지 않는다("텔레그램 사용 가능자 / 아이디 boss1234").
    if (!idLike && MESSENGER_SKILL.test(after)) continue;
    const w = MESSENGER_WORK.exec(after);
    if (w) work ??= m[0] + w[0];
    else block ??= m[0];
  }
  return { block, work };
}

/**
 * 처음 정리: 전각 숫자 · 기호("０１０－１２３４")를 반각으로(NFKC). 한글 자모(ㅋㅌ · ㅅㅂ)는 NFKC 가 첫소리 자모로 바꿔
 * 자모 규칙이 안 걸리므로 자모 · 완성형 한글은 빼고 바꾼다.
 */
function normalizeText(text: string): string {
  return (
    text
      // 눈에 안 보이는 글자(폭 없는 띄어쓰기 · 이음 · 글자 사이 하이픈)를 지운다("유\u200B흥" → "유흥").
      .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "")
      .replace(/[^\u3130-\u318F\uAC00-\uD7A3]+/g, (s) => s.normalize("NFKC"))
      .normalize("NFC")
      // 동양식 마침표(。 · ｡는 NFKC 뒤 。)를 점으로("baro。com").
      .replace(/\u3002/g, ".")
  );
}

/**
 * 한 글자씩 띄어 쓴 한글을 붙인다("유 흥" → "유흥", "텐 프 로" → "텐프로", "수 거 책" → "수거책").
 * 따로 선 한 글자가 둘 이상 이어질 때만 붙인다("주 5일 근무 · 19 금 휴무 · 1 건 마다"는 그대로). 성인 · 불법 막기 규칙에만 쓴다.
 */
function joinSpacedLetters(text: string): string {
  return text.replace(/(?<![가-힣])[가-힣](?:[\s.·\-_*/ㅡ‐‑‒–—―−]+[가-힣](?![가-힣]))*[\s.·\-_*/ㅡ‐‑‒–—―−]+[가-힣]/g, (m) => m.replace(/[^가-힣]/g, ""));
}

/**
 * 성인 · 유흥. block: 막을 말. suspect: 아니라는 말 · 위치 설명으로 예외가 된 말(확인 대기).
 * 예외는 "막기 → 통과"가 아니다 — 아니라는 말이 붙은 성인 말은 확인 대기, "유흥 없음 · 유흥가 인근"은 같은 문장에 위험한 말이
 * 있을 때 확인 대기, 거기에 "룸 가능 · 2차 가능"까지 있으면 막는다.
 */
function adultIn(raw: string): { block: string | null; suspect: string | null } {
  const joined = joinSpacedLetters(raw);
  const texts = joined === raw ? [raw] : [raw, joined];
  for (const t of texts) {
    const m = firstMatch(ADULT_ANY, t) ?? firstMatch(ADULT_WORD, t);
    if (m) return { block: m, suspect: null };
  }
  let suspect: string | null = null;
  for (const t of texts) {
    suspect = firstMatch(ADULT_WORD_LOOSE, t);
    if (suspect) break;
    for (const s of sentences(t)) {
      const risky = /유흥/.test(s) ? ADULT_RISKY.exec(s) : null;
      if (risky) {
        suspect = `유흥 · ${risky[0]}`;
        break;
      }
    }
    if (suspect) break;
  }
  if (!suspect) return { block: null, suspect: null };
  const escalate = texts.map((t) => ADULT_ESCALATE.exec(t)?.[0]).find(Boolean);
  return escalate ? { block: escalate, suspect: null } : { block: null, suspect };
}

function illegalIn(raw: string): string | null {
  const joined = joinSpacedLetters(raw);
  return firstMatch(ILLEGAL, raw) ?? (joined === raw ? null : firstMatch(ILLEGAL, joined));
}

function hasIdLike(raw: string): boolean {
  return ID_LIKE.some((p) => p.test(raw));
}

function contactIn(raw: string): string | null {
  const idLike = hasIdLike(raw);
  return (
    firstMatch(CONTACT_RAW, raw) ??
    (idLike ? LINE_ID_STRICT : LINE_ID).exec(raw)?.[0] ??
    firstMatch(CONTACT_SQUASHED, squash(raw)) ??
    messengerIn(raw, idLike).block
  );
}

export interface ModerateOptions {
  /**
   * 상호 · 대표자 칸도 막기 규칙으로 막는다. 사업자 다시 확인(사장님이 직접 고쳐 적는 상호)에서 쓴다.
   * 공고 저장에서는 상호를 폼에서 못 고치므로 끈 채(확인 대기만) 둔다.
   * 켜도 상호의 성인 · 유흥 말("유흥식품")은 실제 상호일 수 있어 막지 않고 확인 대기로 둔다.
   * 대표자는 사람 이름이라 연락처 규칙만 본다("유흥수" 통과).
   */
  blockBusinessName?: boolean;
}

export function moderateJobPost(
  input: Partial<Record<ModerationField, string | null | undefined>>,
  opts: ModerateOptions = {},
): ModerationResult {
  const blocked: ModerationHit<ModerationBlockKind>[] = [];
  const review: ModerationHit<ModerationReviewKind>[] = [];
  const errors: Partial<Record<ModerationField, string>> = {};
  const block = (field: ModerationField, kind: ModerationBlockKind, match: string) => {
    blocked.push({ field, kind, match });
    if (!errors[field]) errors[field] = MODERATION_BLOCK_MESSAGES[kind];
  };

  const address = normalizeText(input.address ?? "");
  if (address.trim()) {
    const m = contactIn(address);
    if (m) block("address", "contact", m);
  }

  // 대표자: 연락처만. 사업자 다시 확인(blockBusinessName)에서는 막고, 아니면 확인 대기.
  const rep = normalizeText(input.representativeName ?? "");
  if (rep.trim()) {
    const m = contactIn(rep);
    if (m && opts.blockBusinessName) block("representativeName", "contact", m);
    else if (m) review.push({ field: "representativeName", kind: "suspicious", match: m });
  }

  for (const field of TEXT_FIELDS) {
    const raw = normalizeText(input[field] ?? "");
    if (!raw.trim()) continue;

    const adult = adultIn(raw);
    const money = findMoney(raw);
    const hits: [ModerationBlockKind, string | null][] = [
      ["contact", contactIn(raw)],
      ["money", money.block],
      ["illegal", illegalIn(raw)],
      ["adult", adult.block],
    ];
    for (const [kind, match] of hits) {
      if (!match) continue;
      // 상호는 사장님이 폼에서 고칠 수 없고(사업자 등록 상호) 헛걸리면 공고를 아예 못 올리므로 막지 않고 관리자가 본다.
      // 사업자 다시 확인에서도 상호의 성인 · 유흥 말은 확인 대기(실제 상호 "유흥식품" 같은 경우).
      if (field === "businessName" && (!opts.blockBusinessName || kind === "adult")) review.push({ field, kind: "suspicious", match });
      else block(field, kind, match);
    }

    const suspect = firstMatch(ILLEGAL_SUSPECT, raw) ?? messengerIn(raw, hasIdLike(raw)).work ?? adult.suspect;
    // 돈 확인 대기 사유는 다른 의심 사유에 가려지지 않게 따로 남긴다.
    if (money.suspect) review.push({ field, kind: "suspicious", match: `돈 · ${money.suspect}` });
    const flagged: [ModerationReviewKind, string | null][] = [
      ["suspicious", hits.some(([k, m]) => k === "illegal" && m) ? null : suspect],
      ["discrimination", firstMatch(DISCRIMINATION, raw)],
      ["profanity", firstMatch(PROFANITY, raw)],
      ["repetition", findRepetition(raw)],
    ];
    for (const [kind, match] of flagged) {
      if (match && !review.some((h) => h.field === field && h.kind === kind)) review.push({ field, kind, match });
    }
  }

  return {
    blocked,
    review,
    errors,
    flags: review.map((h) => `${h.kind}:${h.field}:${h.match}`),
  };
}
