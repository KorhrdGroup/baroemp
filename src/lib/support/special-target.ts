import type { SupportProgram } from "@/types";

/**
 * 특정 집단만 신청할 수 있는 지원제도(북한이탈주민 · 장애인 · 폭력피해자 · 한부모 · 자활 등) 알아보기.
 *
 * 12-09 가상 회원 점검: 58세 서울 실직자 · 63세 전남 은퇴자 같은 일반 회원 결과 상위 10건에
 * "북한이탈주민 교육비" · "성매매피해자 자활" · "발달장애인 자격증" · "폭력피해자 주거지원"이 올라왔다.
 * 등급 계산이 나이 · 지역 · 취업상태만 보고 "누가 신청할 수 있는지(대상 집단)"를 보지 않았기 때문이다.
 *
 * 원칙: "그 집단에 한정"인 제도만 잡는다. "장애인 우대" · "취약계층(저소득층, 장애인, 결혼이민자 …)" ·
 * "청년 및 장애인 등"처럼 그 집단을 우대하거나 여러 대상 중 하나로 넣은 제도는 일반 회원도 신청할 수 있어 건드리지 않는다.
 *
 *  1) 제목에 집단 이름이 있으면 한정(예: "북한이탈주민 자격증 취득 지원", "자활근로(기초, 차상위)").
 *     단 제목에 우대 · 감면 · 취약계층 같은 말이 같이 있으면 아니다.
 *  2) 제목에 없으면 지원대상 첫 줄(머리 항목)을 본다. 괄호 · 법 이름(「…」)을 걷어 내고
 *     - 우선 · 우대 · 가점 · 포함 · 취약 · 소외계층 같은 말이 있으면 한정 아님
 *     - "저소득층, 맞벌이, 한부모 가정 자녀 등"처럼 쉼표로 나열한 짧은 항목 중 집단이 아닌 것이 있으면 한정 아님
 *     - 집단이 셋 이상 나오면(취약계층 나열) 한정 아님
 *     - 머리 항목이 "국민기초생활수급자"처럼 짧고, 같은 글머리표의 다른 항목 중 집단이 아닌 것("만65세 이상 고령자")이
 *       있으면 여러 대상 중 하나라 한정 아님
 *     - 머리 줄이 거주 조건뿐("하남시에 주민등록을 둔 자")이면 다음 줄을, "다음의 조건을 모두 충족하는 자"면 아래 줄을,
 *       짧은 소제목("○ 농업용 드론")이면 소제목마다 첫 설명 줄을 본다
 *  3) 경력단절여성 · 여성 · 청년 · 중장년 · 어르신 · 저소득(소득 기준)은 일반 대상으로 본다
 *     (나이 · 소득은 다른 칸에서 따로 본다. 성별은 받지 않는다).
 *  4) 지원대상 머리 줄이 "…을 고용한 … 사업주"면 제목보다 먼저 사업주·기업 한정(개인 회원은 신청 못 함).
 *     "소상공인 사업주"처럼 자영업자 본인이 받는 제도는 사업주 한정이 아니다 — 근로자를 고용 · 채용한 쪽이거나
 *     제목이 고용촉진 · 고용장려 류일 때만 사업주 한정(12-10 리뷰).
 *  5) 귀농 · 귀어 제도라도 농업 밖 사람이 들어올 수 있으면(귀농 희망자 · 예비 귀농인 · (예비)청년농 · 계획 중인 지역주민 ·
 *     상관없이) 한정 아님(12-09 리뷰). "청년농업인 중 … (예정자 포함)"처럼 이미 농업인 범주 안의 예정자는 한정 그대로(12-10).
 *     학점은행제 · 평생교육 · 후학습 학습자는 학생으로 보지 않는다.
 *
 * 회원 답변(지원금 진단 "해당되는 항목")으로 확인할 수 있는 집단은 한부모 · 장애 · 기초수급/차상위 · 국가유공자 넷이다.
 */

export type SpecialTargetGroup =
  | "north_korean_defector"
  | "disability"
  | "violence_victim"
  | "basic_livelihood"
  | "single_parent"
  | "veteran"
  | "marriage_migrant"
  | "homeless"
  | "ex_offender"
  | "military"
  | "student"
  | "farmer"
  | "care_leaver"
  | "employer";

interface GroupRule {
  group: SpecialTargetGroup;
  label: string;
  pattern: RegExp;
  /** 지원금 진단 "해당되는 항목" 답 코드. 없으면 회원에게 묻지 않는 집단이라 늘 "확인 필요". */
  trait?: string;
}

const GROUP_RULES: GroupRule[] = [
  { group: "north_korean_defector", label: "북한이탈주민", pattern: /북한\s?이탈|탈북|새터민/ },
  {
    group: "disability",
    label: "장애인",
    trait: "disability",
    pattern: /장애인|장애학생|장애아동|장애가구|장애가정|발달장애|지적장애|자폐|시각장애|청각장애|지체장애|정신장애|중증장애|심신장애|정신질환자|조현병|정신\s?건강\s?복지\s?센터\s?등록/,
  },
  {
    group: "violence_victim",
    label: "범죄·폭력 피해자",
    pattern: /성매매|폭력\s?피해|가정폭력|성폭력|스토킹|범죄\s?피해|인신매매/,
  },
  {
    group: "basic_livelihood",
    label: "기초생활수급·차상위",
    trait: "basic_livelihood",
    // "수급자"만으로는 잡지 않는다(구직급여 · 실업급여 수급자). "자활"만으로도 잡지 않는다("자립·자활을 원하며").
    pattern: /기초\s?생활\s?(보장\s?)?수급|기초\s?수급|국민\s?기초|생계\s?급여|의료\s?급여|차상위|자활\s?(근로|참여|사업|센터|성공|기금)/,
  },
  { group: "single_parent", label: "한부모 가족", trait: "single_parent", pattern: /한\s?부모|미혼모|모자\s?가족|부자\s?가족/ },
  { group: "veteran", label: "국가유공자·보훈 대상", trait: "veteran", pattern: /보훈|유공자|참전|상이군경/ },
  { group: "marriage_migrant", label: "결혼이민·다문화 가족", pattern: /결혼\s?이(민|주)|다문화|이주\s?여성|중도\s?입국/ },
  { group: "homeless", label: "노숙인", pattern: /노숙|쪽방/ },
  { group: "ex_offender", label: "출소자·보호관찰 대상", pattern: /출소|갱생\s?보호|보호\s?관찰|수형자/ },
  {
    group: "military",
    label: "제대·전역 군인",
    // "고흥군인"(고흥군 + 인) · "시 전역"(全域)을 잡지 않게 앞뒤를 좁힌다.
    pattern: /제대\s?군인|전역\s?(예정|장병|군인|간부)|장기\s?복무|(?<![가-힣])군인|장병/,
  },
  {
    group: "student",
    label: "학생·학자금 대출자",
    pattern: /장학|학자금|대학\s?\(?원?\)?\s?생|대학원생|재학생|재학\s?중|고등학생|중학생|초등학생|장애\s?학생/,
  },
  {
    group: "farmer",
    label: "농어업인·귀농",
    // "영농"은 넣지 않는다("스마트팜 영농 기술을 배우고자 하는 청년"은 일반 청년 대상).
    // "농업종합자금" · "농업정책자금"은 농업경영체만 받는 정책 융자다(지원대상은 원예 · 가공 · 종자업 … 사업 갈래별로 적혀 있다).
    pattern: /농업인|어업인|임업인|농(어)?업\s?경영체|후계\s?농|창업농|귀농|귀어|귀촌|농가|농업\s?(?:종합|정책)\s?자금/,
  },
  { group: "care_leaver", label: "자립준비청년", pattern: /자립\s?준비\s?청년|보호\s?종료|보호대상\s?아동|위기\s?청소년|청소년\s?복지\s?시설|아동\s?복지\s?시설/ },
];

/**
 * 지원대상 머리 항목이 "장애인을 고용한 … 사업주"처럼 사업주(기업)이면 개인 회원은 신청할 수 없다.
 * audience 가 개인으로 들어온 제도라도(예: "장애인 고용촉진장려금 지원") 제목의 집단보다 이걸 먼저 본다.
 * 집단 규칙(GROUP_RULES)에 넣지 않는다 — 제목 · 나열 항목의 "기업"까지 잡으면 안 된다.
 */
const EMPLOYER: GroupRule = {
  group: "employer",
  label: "사업주·기업",
  // "… 사업주" 로 끝나거나, "…을 고용한 … 기업"처럼 고용 · 채용한 쪽이 대상. "예비창업자 및 창업기업" 같은 창업 지원은 잡지 않는다.
  pattern: /사업주(?:\s?등)?$|(?:고용|채용)(?:한|하는|하고\s?있는|하려는)\s[^,]*(?:기업|사업장|업체|법인)(?:\s?등)?$/,
};
/**
 * "… 사업주"로 끝나도 남을 고용하는 쪽이라는 말이 있어야 사업주 한정이다. "소상공인 사업주" · "1인 자영업 사업주"는
 * 자영업자 본인이 받는 제도라 개인 회원도 해당할 수 있다(12-10 리뷰). 고용보험 가입 여부만 적은 것은 고용으로 치지 않는다.
 */
const EMPLOYING = /(?:고용|채용)(?!\s?보험)|근로자|직원|인력/;
/** 제목이 이런 말이면 "… 사업주" 대상은 고용한 쪽이다(예: "장애인 고용촉진장려금" — 지원대상: 사업주). */
const EMPLOYER_TITLE = /고용\s?촉진|고용\s?장려|채용\s?장려|고용\s?유지|고용\s?안정|인건비/;

/**
 * 귀농 · 귀어 · 농업인 제도라도 지원대상에 이런 말이 있으면 "앞으로 농업을 하려는 사람"도 받는다(귀농 희망 중장년이 핵심 회원).
 * 예: "귀어업인(희망자 포함)", "(귀농희망자) … 전입 예정인 자", "예비귀농인", "(예비)청년농", "예비 농업창업 농업인",
 * "농업 분야 취‧창업을 희망하는 자", "창업을 계획 중인 지역주민",
 * "귀농 여부 및 지역과 상관없이".
 * 그냥 "예정자 · 예정인 · 예비"는 보지 않는다 — "청년농업인 중 경영체 등록 5년 이하(예정자 포함)"는 이미 농업인 범주 안의
 * 예정자라 농업 밖 사람이 들어올 수 없다(12-10 리뷰).
 */
const FARMER_OPEN_MARKERS =
  /희망자|귀(?:농|어|촌)\s?(?:희망|예정|예비)|예비\s?\)?\s?(?:귀농|귀어|귀촌|청년\s?농|창업\s?농|농업\s?창업|농업인|어업인)|창업을?\s?희망|계획\s?중인|준비\s?(?:하고\s?있는|중인)|지역\s?주민|상관\s?없이/;

/** 학점은행제 · 평생교육 학습자는 나이와 상관없는 일반 성인 학습자라 "학생" 집단으로 보지 않는다. */
const LIFELONG_LEARNER = /학점\s?은행|평생\s?교육|후학습/;

/** 그 집단을 "우대 · 포함 · 나열"하는 말. 이런 말이 있으면 일반 회원도 신청할 수 있다고 본다. */
const INCLUSIVE_MARKERS = /우선|우대|가점|가산|포함|특별\s?선발|특별\s?채용|면제|감면|취약|사회적\s?약자|소외\s?계층|배려/;
/**
 * 제목에서 집단 이름과 함께 있으면 한정이 아니라고 보는 말.
 * "감면" · "면제"는 넣지 않는다 — "심신장애인 학자금대출 채무면제"처럼 그 집단만 받는 면제가 있다.
 */
const TITLE_INCLUSIVE_MARKERS = /우대|가점|취약\s?계층|사회적\s?약자|소외\s?계층/;

/** 일반 회원을 가리키는 말. 집단 이름과 "및 · 또는 · 쉼표"로 나란히 있으면 "이 중 하나"라 한정이 아니다. */
const GENERAL_PEOPLE = "청년|중장년|신중년|구직자|구직청년|미취업자|실업자|취업자|취업준비생|근로자|재직자|주민|시민|도민|구민|군민|국민|여성|어르신|노인|고령자|누구나";
const GENERAL_PEOPLE_PATTERN = new RegExp(GENERAL_PEOPLE);
/** 제목의 "청년·대학생", "청년미취업자 및 대학생", "청년 취업자, 농업인" 같은 나란히 쓴 묶음. */
const TITLE_GENERAL_PAIR = new RegExp(
  `(?:${GENERAL_PEOPLE})\\s?(?:및|·|ㆍ|,|와|과)\\s?[가-힣]+|[가-힣]+\\s?(?:및|·|ㆍ|,)\\s?(?:${GENERAL_PEOPLE})`,
  "g",
);
/** "북한이탈주민 및 그 자녀"의 "자녀"처럼 집단에 딸린 사람(일반 대상으로 치지 않는다). */
const DEPENDENT_ONLY = /^(그\s?)?(본인|자녀|가족|배우자|동반\s?가족|보호자|유족|후견인)(\s?등)?$/;

/** 줄 앞 글머리표 · 번호(○, ㅇ, -, 1), 가., ①). */
const BULLET_PREFIX = /^(?:\s|[○●◎ㅇ▢□■◦▫•∙·\-–*]|\d{1,2}[.)]|[①-⑳]|[가-하][.)])+/u;
/** "(지원대상)" · "지원대상 :" · "신청자격:" 같은 머리말. */
const LABEL_PREFIX = /^[([<〔【]?\s*(?:지원\s?대상|참여\s?대상|신청\s?대상|선정\s?대상|신청\s?자격|참여\s?자격|대상자?)\s*[)\]>〕】]?\s*[:：]?\s*/;

export interface SpecialTargetGroupInfo {
  group: SpecialTargetGroup;
  label: string;
  trait?: string;
}

export interface SpecialTargetDetection {
  groups: SpecialTargetGroupInfo[];
  /**
   * 집단이 여럿일 때 모두 해당해야 하는지(all — "장애학생", "장애인 중 기초생활수급자"),
   * 그중 하나면 되는지(any — "○ 국민기초생활수급자 ○ 한부모가족 ○ 등록 장애인"처럼 줄마다 나열).
   */
  match: "all" | "any";
  /** 무엇을 보고 한정이라고 했는지(점검 · 테스트용). */
  source: "title" | "target";
}

function stripBrackets(text: string): string {
  return text
    // "농업(법)인" · "농업(법인)"은 괄호를 걷으면 "농업 인"이 돼 농업인으로 못 읽는다.
    .replace(/\(법인?\)/g, "")
    .replace(/[「｢『][^」｣』]*[」｣』]/g, " ")
    .replace(/\([^)]*\)|（[^）]*）|\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function groupsIn(text: string): GroupRule[] {
  const lifelong = LIFELONG_LEARNER.test(text);
  return GROUP_RULES.filter((rule) => rule.pattern.test(text) && !(lifelong && rule.group === "student"));
}

function toInfo(rules: GroupRule[]): SpecialTargetGroupInfo[] {
  return rules.map(({ group, label, trait }) => ({ group, label, trait }));
}

interface Item {
  bullet: string;
  text: string;
}

/** 지원대상 원문을 줄(항목) 단위로 — 글머리표와 "지원대상:" 머리말을 떼고 빈 줄은 버린다. */
function splitItems(description: string): Item[] {
  const items: Item[] = [];
  for (const raw of description.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const bullet = trimmed.match(BULLET_PREFIX)?.[0].trim() ?? "";
    const text = trimmed.replace(BULLET_PREFIX, "").replace(LABEL_PREFIX, "").trim();
    if (text.length < 2) continue;
    items.push({ bullet, text });
  }
  return items;
}

/** 머리 항목의 첫 마디 — 덧붙인 설명(" - …", "※ …", " * …")은 자른다. */
function leadClause(text: string): string {
  return text.split(/\s[-–]\s|※|\s\*\s|;/)[0].trim();
}

/**
 * 나열(쉼표 · 및 · 또는) 중에 집단이 아닌 대상이 섞여 있는지.
 * 예: "저소득층, 맞벌이, 한부모 가정 자녀 등" · "18~39세 미취업 청년 구직자 및 특성화고 3학년 재학생".
 * 일반 회원을 가리키는 말(청년 · 구직자 · 주민 …)이 있거나, 짧은 항목(12자 이하)이 사람을 가리키는 말(…층 · …자 · …가정)로
 * 끝나면 일반 대상으로 본다. "원예, 축산물을 생산하는 농업경영체"의 "원예"처럼 사람이 아닌 짧은 말은 나열로 치지 않는다.
 * 긴 항목은 대상 나열이 아니라 덧붙인 조건("… 받은 자로, 참여 제외 대상에 해당하지 아니하는 자")일 수 있어 보지 않는다.
 */
function listParts(clause: string): string[] {
  return clause
    .split(/[,，、]|\s(?:및|또는|혹은)\s/)
    .map((s) => s.replace(/[*＊]/g, "").trim())
    .filter(Boolean);
}

/** 사람(대상)을 가리키는 짧은 말의 끝. */
const PEOPLE_NOUN_END = /(?:층|자|인|생|민|족|가구|가정|세대|부모|맞벌이|아동|유아|청소년|부부|가장)$/;

function isGeneralListPart(part: string): boolean {
  if (groupsIn(part).length > 0 || DEPENDENT_ONLY.test(part)) return false;
  if (GENERAL_PEOPLE_PATTERN.test(part)) return true;
  const noun = part.replace(/\s?등$/, "").trim();
  return part.length <= 12 && PEOPLE_NOUN_END.test(noun);
}

function hasGeneralListItem(clause: string): boolean {
  const parts = listParts(clause);
  if (parts.length < 2) return false;
  return parts.some(isGeneralListPart);
}

/**
 * 지원대상 머리 줄이 사업주(고용한 쪽)인지. 일반 회원 · 창업 준비자가 같이 적혀 있으면 아니다.
 * "… 사업주"로만 끝나면 고용한다는 말(EMPLOYING)이 있거나 제목이 고용촉진 류(EMPLOYER_TITLE)일 때만 — "소상공인 사업주"는 아니다.
 */
function isEmployerClause(clause: string, title: string): boolean {
  if (!EMPLOYER.pattern.test(clause) || /예비|창업/.test(clause)) return false;
  if (/사업주(?:\s?등)?$/.test(clause) && !EMPLOYING.test(clause) && !EMPLOYER_TITLE.test(title)) return false;
  // "중장년 구직자, 재직자 및 고용예정 사업주"처럼 개인과 나란히 쓴 사업주는 한정이 아니다("상시근로자수"의 근로자는 대상이 아니다).
  const parts = listParts(clause);
  return parts.length < 2 || !parts.some((part) => !EMPLOYER.pattern.test(part) && isGeneralListPart(part));
}

/** 한 항목(줄)만 보고 한정 집단 — 우대 · 나열 · 집단 셋 이상이면 null. */
function clauseGroups(text: string): GroupRule[] | null {
  const clause = stripBrackets(leadClause(text));
  if (INCLUSIVE_MARKERS.test(clause)) return null;
  const found = groupsIn(clause);
  if (found.length === 0 || found.length >= 3) return null;
  if (hasGeneralListItem(clause)) return null;
  return found;
}

/** "신청일 기준 하남시에 주민등록을 둔 자"처럼 거주 조건만 적은 머리 줄 — 실제 대상은 다음 줄부터다. */
const RESIDENCY_ONLY = /^.{0,30}(?:주민\s?등록|거주|주소)[^,]{0,30}(?:둔|두고\s?있는|된|되어\s?있는|있는|하는|한)\s?(?:자|사람|분|세대|가구)$/;
/** "다음의 조건을 모두 충족하는 자" — 아래 줄이 모두 갖춰야 하는 조건이다. */
const ALL_OF_HEADER = /다음.{0,6}(?:조건|요건|사항).{0,6}모두.{0,4}(?:충족|해당|만족|갖춘)/;
/** "모두 충족" 아래 줄 중 갖춰야 하는 조건이 아닌 줄(제외 · 불가 · 우선 · ※ 덧붙임). */
const NOT_REQUIRED_LINE = /제외|불가|우선|※/;

/** 같은 글머리표 줄(형제)과 그 아래 줄들로 묶는다. */
function sections(items: Item[]): Array<{ head: Item; body: Item[] }> {
  const bullet = items[0].bullet;
  const result: Array<{ head: Item; body: Item[] }> = [];
  for (const item of items) {
    if (result.length === 0 || (item.bullet === bullet && bullet !== "")) result.push({ head: item, body: [] });
    else result[result.length - 1].body.push(item);
  }
  return result;
}

function union(rules: GroupRule[]): GroupRule[] {
  return [...new Map(rules.map((rule) => [rule.group, rule])).values()];
}

function detectFromItems(items: Item[], title: string, depth = 0): Omit<SpecialTargetDetection, "source"> | null {
  const lead = items[0];
  if (!lead || depth > 2) return null;
  const clause = stripBrackets(leadClause(lead.text));

  // "장애인을 고용한 도내 … 사업주" — 개인이 아니라 사업주가 신청한다.
  if (isEmployerClause(clause, title)) return { groups: toInfo([EMPLOYER]), match: "all" };

  if (groupsIn(clause).length === 0) {
    // 거주 조건만 적은 머리 줄은 건너뛰고 다음 줄을 머리로 본다(거주 + 다음 줄 대상).
    if (RESIDENCY_ONLY.test(clause)) return detectFromItems(items.slice(1), title, depth + 1);
    // "다음의 조건을 모두 충족하는 자" — 아래 줄 중 집단이 있는 줄은 모두 갖춰야 하는 조건이라 한정.
    // 단 "기초생활수급자는 제외" · "참여 불가" · "우선 선발" · "※ …" 줄은 갖춰야 하는 조건이 아니라 빼거나 덧붙인 말이다(12-10 리뷰).
    if (ALL_OF_HEADER.test(clause)) {
      const found = items
        .slice(1)
        .filter((item) => !NOT_REQUIRED_LINE.test(item.text))
        .flatMap((item) => clauseGroups(item.text) ?? []);
      return found.length > 0 ? { groups: toInfo(union(found)), match: "all" } : null;
    }
    // "○ 농업용 드론 - … 농업인에게 ○ 곡물건조기 - … 농업인 단체" — 짧은 소제목 줄마다 첫 설명 줄이 모두 집단이면 그중 하나.
    if (clause.length <= 15 && !GENERAL_PEOPLE_PATTERN.test(clause)) {
      const parts = sections(items);
      if (parts.length < 2) return null;
      const found: GroupRule[] = [];
      for (const { head, body } of parts) {
        if (groupsIn(stripBrackets(leadClause(head.text))).length > 0 || !body[0]) return null;
        const groups = clauseGroups(body[0].text);
        if (!groups) return null;
        found.push(...groups);
      }
      return { groups: toInfo(union(found)), match: "any" };
    }
    return null;
  }

  const found = clauseGroups(lead.text);
  if (!found) return null;

  // 머리 항목이 이름만 적은 짧은 줄이면, 같은 글머리표로 이어지는 항목들이 "이 중 하나" 나열일 수 있다.
  if (clause.length <= 20) {
    const siblings = items.slice(1).filter((item) => item.bullet === lead.bullet && item.bullet !== "");
    const all = [...found];
    for (const sibling of siblings) {
      const siblingClause = stripBrackets(leadClause(sibling.text));
      const siblingGroups = groupsIn(siblingClause);
      if (siblingGroups.length === 0 || INCLUSIVE_MARKERS.test(siblingClause)) return null;
      all.push(...siblingGroups);
    }
    if (siblings.length > 0) return { groups: toInfo(union(all)), match: "any" };
  }
  // "한부모 또는 장애인"처럼 항목마다 집단이 하나씩이면 그중 하나, "장애인 중 기초생활수급자"처럼 한 항목에 겹치면 모두.
  const parts = listParts(clause);
  const eachPartOneGroup = found.length >= 2 && parts.length >= 2 && parts.every((part) => groupsIn(part).length <= 1);
  return { groups: toInfo(found), match: eachPartOneGroup ? "any" : "all" };
}

/** 귀농 희망자 · 예비 귀농인도 받는 제도에서 농어업인 집단을 뺀다. 남는 집단이 없으면 null. */
function withoutOpenFarmer<T extends { groups: SpecialTargetGroupInfo[] }>(detection: T | null, text: string): T | null {
  if (!detection || !detection.groups.some((g) => g.group === "farmer") || !FARMER_OPEN_MARKERS.test(text)) return detection;
  const groups = detection.groups.filter((g) => g.group !== "farmer");
  return groups.length > 0 ? { ...detection, groups } : null;
}

/** 이 제도가 특정 집단에만 열려 있으면 그 집단들, 아니면 null. */
export function detectSpecialTarget(
  program: Pick<SupportProgram, "title" | "targetDescription">,
): SpecialTargetDetection | null {
  const description = program.targetDescription?.trim() ?? "";
  const items = description ? splitItems(description) : [];
  const fullText = `${program.title}\n${description}`;

  // 지원대상 머리 줄이 사업주면 제목의 집단("장애인 고용촉진장려금")보다 먼저 — 개인이 받는 돈이 아니다.
  if (items[0] && isEmployerClause(stripBrackets(leadClause(items[0].text)), program.title)) {
    return { groups: toInfo([EMPLOYER]), match: "all", source: "target" };
  }

  // 제목은 괄호 안 말도 본다("자활근로(기초, 차상위)") — 괄호 기호만 벗긴다.
  const titleText = program.title.replace(/[()（）[\]「｢『」｣』]/g, " ").replace(TITLE_GENERAL_PAIR, " ");
  if (!TITLE_INCLUSIVE_MARKERS.test(titleText)) {
    const titleGroups = groupsIn(titleText);
    if (titleGroups.length > 0) {
      const fromTitle = withoutOpenFarmer({ groups: toInfo(titleGroups), match: "all" as const, source: "title" as const }, fullText);
      if (fromTitle) return fromTitle;
      // 귀농 제목인데 희망자도 받는다 — 지원대상 원문으로 다시 본다(다른 집단 한정일 수도 있다).
    }
  }
  if (items.length === 0) return null;
  const fromTarget = withoutOpenFarmer(detectFromItems(items, program.title), fullText);
  return fromTarget ? { ...fromTarget, source: "target" } : null;
}

/**
 * 회원이 그 집단에 해당한다고 답했는지 — 지원금 진단 "해당되는 항목"(한부모 · 장애 · 기초수급 · 유공자)을 골랐을 때만 true.
 * 묻지 않는 집단(북한이탈주민 · 피해자 · 결혼이민 · 학생 …)이나 답하지 않은 경우는 알 수 없어 false.
 * 집단이 여럿이면 detection.match 에 따라 모두(all) 또는 하나(any).
 */
export function isSpecialTargetSatisfied(
  detection: SpecialTargetDetection,
  householdTraits: readonly string[] | undefined,
): boolean {
  const traits = new Set(householdTraits ?? []);
  const has = (g: SpecialTargetGroupInfo) => g.trait !== undefined && traits.has(g.trait);
  return detection.match === "all" ? detection.groups.every(has) : detection.groups.some(has);
}

/**
 * 화면에 적을 집단 이름. 모두 해당해야 하면 "장애인 + 학생·학자금 대출자", 그중 하나면 "한부모 가족 또는 장애인".
 * 쉼표로 이으면 "그리고"인지 "또는"인지 알 수 없다(이름 안에도 가운뎃점이 있다).
 */
export function specialTargetLabel(detection: SpecialTargetDetection): string {
  return detection.groups.map((g) => g.label).join(detection.match === "all" ? " + " : " 또는 ");
}

/**
 * 한정 대상에 해당하지 않거나 모를 때 빼는 점수. 일반 제도 점수가 45~75라 40을 빼면 하위권(5~35)으로 내려간다.
 * 매칭 엔진(어드민 "맞는 지원금")도 같은 값을 쓴다.
 */
export const SPECIAL_TARGET_PENALTY = 40;
/** 회원이 그 집단에 해당한다고 답했을 때 더하는 점수. */
export const SPECIAL_TARGET_MATCH_SCORE = 15;
