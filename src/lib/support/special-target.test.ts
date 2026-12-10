import { test } from "node:test";
import assert from "node:assert/strict";
import type { CareerProfile, SupportProgram } from "@/types";
import { SimpleRuleBasedMatchingEngine } from "@/lib/matching/engine";
import { detectSpecialTarget, isSpecialTargetSatisfied, SPECIAL_TARGET_PENALTY, specialTargetLabel } from "./special-target";

/*
  픽스처: 2026-12-09 운영 support_programs(게시 중 · 관련도 20+ · 개인 513건)의 title · target_description 원문.
  긴 원문은 앞 300자만 옮겼다(감지는 제목과 지원대상 머리 항목만 본다).
*/
const TARGETS: Record<string, string> = {
  "북한이탈주민 취업역량 강화 교육비 지원":
    "취업을 위하여 학원 수강을 희망하는 북한이탈주민",
  "성매매피해자등의 자활 지원":
    "○ 탈성매매여성중 자활자립 대상자",
  "발달장애인 자격증 취득비용 지원":
    "관내 거주 18세 이상 ~ 65세 미만 발달장애인(지적, 자폐성)",
  "폭력피해자 주거지원":
    "○ 기본 원칙\r\n - 가정폭력·성폭력·스토킹 등 피해자 및 동반가족으로 자립·자활을 원하며, 의지가 있는 사람\r\n - 장기 보호시설 입주자, 이주여성도 입주대상자에 포함\r\n - 장애인 피해 여성 또는 동반가족 중 장애인이 있을 경우, 그 장애의 특성을 고려하여 가능한 편리한 주택에 입주할 수 있도록 조치\r\n\r\n○ 입주 우선순위\r\n -  아래의 사유 중 하나에 해당하는 피해자\r\n ∙ 보호시설장, 가정폭력상담소장 또는 1366센터장의 추천을 받은 자로서, 만 10세 이상 남자아동을 동반하여 보호시설 입소가 곤란한 자\r\n ∙ 보호시설에 ",
  "자활근로(기초, 차상위)":
    "1) 지원대상\r\n조건부 수급자, 자활특례자, 일반 수급자 중 희망자(근로 능력 무관), 차상위계층, 전문기술보유자 등\r\n○ 조건부 수급자: 자활사업 참여를 의무 조건으로 생계급여를 받는 수급자\r\n○ 일반 수급자 : 근로 능력 없는 생계급여수급권자 및 조건부과제외자, 의료·주거·교육급여수급권자 중 참여희망자\r\n○ 자활급여특례자: 생계·의료급여 수급자가 자활사업(자활기업·국민취업지원제도 포함)에 참여하여 발생한 소득으로 인하여 소득인정액이 기준 중위소득의 40%를 초과한 경우\r\n○ 차상위계층 등 : 근로 능력이 있고, 소득인정액이 기준",
  "한부모가족복지시설 퇴소자 자립 지원":
    "·한부모가족복지시설 양육지원시설에 2년 이상 거주 후 퇴소하여 관내 거주 예정인 세대로, ‘모’가 다음 중 어느 하나에 해당하는 자\r\n1) 입소 기간 중 직업교육 후 자격증 취득자\r\n2)취업하여 3개월 이상 안정적인 생활을 하는 자\r\n3) 입소기간 중 중‧고등‧대학교를 졸업한 자 \r\n·세대당 15,000천원 지급\r\n ※근거법령: 경기도 한부모가족지원 조례 제8조(지원사업)",
  "전역예정군인 취업컨설팅 서비스":
    "전역예정군인(병사, 단기복무간부, 중기복무간부, 장기복무간부)",
  "(재)광산장학회 장학금":
    "ㅇ 공고일 현재 광산구에 주민등록을 두고 1년이상 거주하고 있는 주민과 그 자녀로 재학중인 학생\r\n\r\n1) 일반장학생 \r\n  - 가정형편이 어려운 대학생*   *('26년 기준) 신청자 직계가족 국민건강보험료가 전국가구 중위소득 100% 이내\r\n  - 대학교(전문대 포함) : 직전 학기 평균 평점이 3.0점 이상이거나(4.5점 만점) 수능 3등급 이내인 대학생\r\n                         \r\n2) 우수장학생 \r\n  - 대학교(전문대 포함) : 직전 학기 평균 평점이 3.0점 이상이거나(4.5점 만점) 수능 2등급 ",
  "귀농어업인 창업 및 주택수리 지원":
    "○ 도시지역에서 1년이상 거주 후 장흥군으로 이주한 5년 이내 만65세 이하의 귀농어업인(주택수리는 연령기준을 적용하지 않음)\r\n○ 귀농교육 8시간이수 한 자, 귀어교육 35시간 이수한 자\r\n○ 농어업경영체 등록하고 농어업에 종사하고 있는 귀농어업인",
  "효사랑 안마사업":
    "▢ 18세 이상 등록 시각장애인 중 ｢의료법｣ 제82조 및 ｢안마사에 관한 규칙｣ 제3조에 의거한 안마사 자격인증을 받은 자로, 효사랑 안마사업 참여 제외 대상에 해당하지 아니하는 자 중, 아래 제외대상에 해당하지 아니하는 자\r\n\r\n〔효사랑 안마사업 참여 제외 대상〕\r\n    \r\n▫ 국민건강보험 직장 가입자(피부양자 제외) \r\n▫ 사업자등록 및 비영리단체 고유번호증이 있는 자 \r\n▫ 정부부처 및 타 지자체에서 추진 중인 재정지원 일자리사업 참여자\r\n▫ 최근 1년 이내 장애인일자리사업 참여 중단 조치를 받은 자\r\n▫ 안마원, 안마시술",
  "저소득층 자격증 취득수당, 수강료 지원":
    "○  기초수급자, 차상위 계층으로 신청일 현재 자활근로에 참가하고 있는 사람",
  "사이버 직업능력개발훈련":
    "○ 디지털능력개발원 : 15세 이상 등록장애인(취업자 포함)\r\n\r\n○ 정부·공공부문\r\n - 공무원 준비과정: 국가 및 지방공무원 임용 기준에 준하는 등록장애인\r\n - 중등교원임용 준비과정: 「장애인복지법」에 의한 등록장애인으로 교원자격증 소지사 또는 익년 2월 취득예정자",
  "새일여성인턴":
    "구직을 희망하는 경력단절여성 및 취업취약계층(결혼이민자, 여성가장 등) 여성",
  "지역공동체일자리사업(전환)":
    "취업취약계층(저소득층, 장애인, 6개월 이상 장기실직자, 결혼이민자, 여성가장, 성매매피해자, 한부모가족 지원법에 의한 보호대상자, 북한이탈주민, 위기청소년, 갱생보호대상자, 수형자로서 출소 후 6개월 미만 자, 노숙인)",
  "공공산림가꾸기 일자리 제공(숲가꾸기패트롤, 산림자원조사단)":
    "○ 신청자격: 신청일 현재 만 18세 이상인 자\r\n - 저소득층, 장애인, 결혼이민자, 북한이탈주민, 위기청소년 등을 포함한 취업취약계층 우선 선발\r\n - 재정지원일자리사업 종합지침 적용하여 반복참여 제한, 소득 자산 기준초과자 참여 제한",
  "서대문행복이룸센터 취∙창업 관련 교육 프로그램 감면":
    "○ 국민기초생활수급자\r\n○ 한부모가족대상자\r\n○ 국가유공자와 자녀\r\n○ 등록 장애인\r\n○ 다자녀 부모\r\n○ 서대문구 거주 만65세 이상 고령자",
  "돌봄유치원 지원":
    "저소득층, 맞벌이, 취업 중인 한부모 가정 자녀 등 추가 돌봄이 필요한 유아",
  "청년도전지원사업 안내":
    "(지원대상) 구직단념청년* , 자립준비청년, 청소년복지시설 입·퇴소 청년, 북한이탈청년,  가습기살균제피해청년, 지역특화청년\r\n   \r\n  * 사업 신청일 이전 6개월간 취업 및 교육·직업훈련 참여 이력이 없고, 구직단념청년 문답표 확인 결과 21점(30점 만점) 이상인 청년(만 18세 이상~34세 이하)",
  "구직청년 면접용 정장 무료 대여":
    "대전에 주민 등록을 한 18~39세 미취업 청년 구직자 및 마이스터·특성화 고등학교 3학년 재학생",
  "무료 소송대리 서비스(청년미취업자 및 대학생)":
    "○ 청년미취업자 및 대학생\r\n - 건강보험료 본인부담금 합산액이 기준중위소득 125% 이하인 자",
  "청년 창업 도전 프로젝트 지원":
    "○ 주민등록상 주소지가 고흥군인 예비 창업가 및 창업 3년 이내 초기 창업가\r\n    (18세 ~ 49세 이하인 청년)",
  "스마트팜 청년창업 보육센터":
    "○ 전공에 관계없이 스마트팜 영농 기술을 배우고자 희망하는 청년\r\n\r\n - 사업 시행 년도 1월 1일 기준 18세 이상 ~ 39세 이하(주민등록 상 ’86. 1. 2. ~ ’08. 1. 1. 출생자)의 대한민국 국적 소지자\r\n\r\n  * 재학생 또는 취업자라도 20개월 교육 과정 의무교육시간 이수 가능자는 신청 가능\r\n\r\n** 스마트팜 청년창업 보육센터 교육 이력(수료 포함)이 있는 경우 지원 불가\r\n\r\n(단, 교육을 수료 하지 않고 불가피한 사유 등으로 중도 포기 사유서를 제출 ·승인 받은 경우는 제외)",
  "청년 취업자, 농업인 주거비 지원":
    "가구 구성원 모두 무주택자이며, 임차보증금 3천만원 이하, 월세 50만원 이하 임대주택에 거주하는 기준중위소득 180% 이하의 청년 가구",
  "미래 청년 일자리":
    "만19세 ~ 39세 서울 거주 미취업 청년\r\n- 의무복무 제대군인은 복무기간에 따라 최대 42세까지 신청 가능",
  "장·노 돌봄서비스":
    "○ 미취업 장애인 15명\r\n○ 독거어르신 75명",
  "청년 행정아르바이트":
    "모집 공고일 현재 광진구에 주민등록이 되어있는 청년\r\n ※ 청년고용촉진특별법 준용 19세~29세\r\n ※ 특별선발 : 국민기초생활수급권자, 차상위계층, 저소득 한부모 가족, 등록장애인, 북한이탈주민, 국가유공자 및 자녀",
  "거제시 중장년 재취업 자격증 응시료 지원사업":
    "○ 주민등록상 거제시 거주 40~64세 이하 중장년층(1962~86년생)",
  "사망·심신장애인 학자금대출 채무면제":
    "□ 다음 조건을 충족하는 채무자\r\n ○ 사망 또는 최초장애(정도)판정일 전 실행한 학자금대출채권 또는 구상채권을 보유한 자\r\n    *  채무면제 대상 학자금대출: 사망 또는 최초장애판정일 전 발생한 학자금대출채권 또는 구상채권\r\n    * (학자금대출채권) 일반 상환 학자금대출, 취업 후 상환 학자금대출, 학자금 유예대출(일반 상환 학자금 특별상환유예, 대졸 미취업자 원리금상환 유예, 군복무 중 이자 \r\n       납부 유예)\r\n    * (구상채권) 재단에서 보증채무를 이행한 정부보증학자금대출",
  "방문보건서비스":
    "○ 독거노인, 다문화가족, 한부모가족, 조손가족, 중장년 고독사 위험군 등 우선 지원",
  "결혼이민자 자격증 취득 교육비 지원":
    "○ 영동군에 주소를 둔 결혼이민자",
  // 12-09 리뷰 2차: 귀농 희망자도 받는 제도 · 사업주 대상 · 학점은행제 · 놓친 한정 제도
  "귀농 농업창업 및 주택구입지원 사업":
    "① (귀농인) 농촌 외의 지역에서 농업 외의 산업분야에 종사한(하는) 자가 농업을 전업으로 하거나, 농업에 종사하면서 이와 관련된 자가 자가(自家) 생산 농산물의 부가가치 제고를 위한 농식품 가공․서비스업을 겸업하기 위해, ‘농촌’으로 이주하여 농업에 종사하는(하려는) 자\r\n  ② (재촌비농업인) 농촌지역에서 거주하면서 농업에 종사하지 않은 자가 농업을 전업으로 하거나, 농업에 종사하면서 이와 관련된 자가(自家) 생산 농산물의 부가가치 제고를 위한 농식품 가공․서비스업을 겸업하기 위해 농업에 종사하는(하려는) 자 \r\n  ③ (귀농희망자) 농촌 외의 지역에서 농업 외의",
  "귀어 창업 및 주택구입 지원(융자)":
    "○ 귀어업인(희망자 포함) 및 재촌비어업인으로서, 사업신청 연도기준 만 65세 이하인 자",
  "귀농 정착 지원":
    "○ 농업관련 창업을 계획 중인 지역주민 및 귀농 귀촌인(진안으로 거주이전 5년 이내)",
  "신규농업인(귀농귀촌) 현장실습 교육":
    "【연수생】           ※ 5가지 조건 중에 1가지 조건이라도 해당되면 대상자\r\n  ❍농식품부 2026년도「청년농업인 영농정착지원사업」신청자\r\n  ❍농촌 이주 5년 이내 귀농인\r\n     * 최초 공고 인원 미달 시 농촌 이주 7년 이내 귀농인으로 확대 가능\r\n  ❍농업경영체 등록 5년 이내 신규농업인\r\n  ❍만 40세 미만 청장년층(귀농 여부 및 지역과 상관없이 지원 가능)\r\n     * 최초 공고 인원 미달 시 만 49세 미만으로 확대 가능\r\n  ❍예비귀농인(공인된 기관에서 실시한 귀농교육을 35시간 이상 이수하고 해당 시군으로 이주계획이 구체적으로 확인되는",
  "청년농업인 선도농가 실습지원":
    "○연수생(청년농업인)\r\n  - 사업시행연도 기준 만 18세 이상 50세 미만 (1976.1.1 ~ 2008.12.31. 출생자)\r\n  - 충주시에서 농업경영 중이거나 준비하고 있는 (예비)청년농 \r\n○선도농가\r\n   - 영농경력 5년이상 우수 농업인·농업법인\r\n   - 관내 신지식농업인, \r\n     전문농 및 창업농업경영인, ICT(정보통신기술)활용  \r\n     농가·우수농업법인, 농식품부 지정 현장실습농장(WPL), \r\n     농업명인 농업마이스터 등 현장실습 운영기관에서 선도농가로 인정한 농가 등\r\n  - 5년 이상의 영농경력과 전문적 기술을 갖춘 농업경영체",
  "귀농인 교육훈련비 지원":
    "○ 봉화군 외 지역에서 3년 이상 주소를 두고 농업 외 다른 분야에 종사하다가, 가족이(부부) 함께 전입해 단독세대를 구성하고 농업에 종사하는 자",
  "학점은행제 학습자 학자금대출":
    "○ 지원대상\r\n  - 교육부장관이 학자금대출 지원기관으로 정하여 고시한 학점은행제 교육훈련기관의 평가인정 학습과정 학습자\r\n\r\n○ 선정기준\r\n - (연령기준) 만 55세 이하\r\n - (성적기준) 성적70/100점(C학점) 이상(신입생 제외)\r\n - (소득기준) 제한없음\r\n - (신용요건) 학자금대출 연체자 및 금융채무불이행자 등 대출 제한",
  "장애인 고용촉진장려금 지원":
    "○ 장애인을 고용한 도내 상시근로자수 5인 ~ 50인 미만 최저임금법에 의한 최저 임금이상을 지급한 사업주(고용보험법에 따른 고용보험에 가입한 장애인 / 장애인 근로자는 매월 16일 이상 근로자를 말하며, 1개월 동안의 소정 근로시간이 60시간 이상인 장애인 근로자)",
  "중장년내일센터":
    "○ 40대 이상 중장년 구직자, 재직자(퇴직예정자) 및 중장년 고용예정 사업주",
  "농업종합자금 지원 (원예, 축산, 가공사업 등)":
    "○ (원예·축산 생산업) 원예, 축산물을 생산하는 농업경영체\r\n\r\n○ (농산물 가공사업) 자가 또는 타인이 생산한 농산물을 가공(가공과 연계된 유통, 저장 포함)하는 농산물 가공사업자 중 다음에 해당하는 경우\r\n - 우리 농산물의 안정적 수요처 확보와 부가가치 제고로 농가 소득증대 및 대외 경쟁력 강화가 기대되는 농업경영체\r\n - 농림축산식품부가 승인한 주류 제조면허 추천업체, 전통식품 명인 또는 신지식인이 운영하는 업체, 국가식품클러스터 입주 기업\r\n - 국산 농산물을 주원료로 사용하는 식품 가공업체(중소기업기본법상 중소기업)\r\n\r\n○ (고품질 우량종자 개발사업) ",
  "농산물 생산비절감 지원":
    "○ 농업용 드론 \r\n - 들녘별 벼 50ha 이상, 밭 10ha 이상 공동방제 계약을 체결한 농협 또는 농업(법)인(자격증 소지 필수)에게 농업용 드론 구입\r\n\r\n○ 농업용 지게차\r\n - 공동영농(생산분야)을 실천하는 농업인 단체, 작목반, 농업(법)인 등 (면허증 소지 필수)\r\n\r\n○ 곡물건조기\r\n - 벼, 맥류 등 재배면적이 최소 5ha 이상으로 곡물건조기를 공동으로 이용할 수 있는 농업인 단체, 작목반, 농업(법)인 등",
  "희망을 드려요(가족지원사업)":
    "○ 신청일 기준 하남시에 주민등록을 둔 자\r\n\r\n○ 조현병/분열형 및 망상성 장애(F20-29), 기분정동장애(F30-39)로 진단받고 하남시정신건강복지센터 등록 대상자\r\n     (가정병상비, 외래치료비, 취업자자립촉진지원비, 응급후송비 중 보호입원의 경우만 해당)\r\n\r\n○ 신경증성/스트레스-연관 및 신체형 장애(F40-49), 소아기 및 청소년기에 주로 발병하는 행동 및 정서장애(F90-98)로 진단받고 하남시정신건강복지센터  등록 대상자\r\n     (외래치료비의 경우만 해당)\r\n\r\n○ 정신장애판정을 받은 자 (가정병상비, 취업자립촉진지원비만 해당)",
  "중소기업 재직자 분할상환약정제도":
    "□ 다음의 조건을 모두 충족하는 자\r\n  ○ 중소기업기본법 제2조에 해당하는 중소기업에 재직 중인 자\r\n  ○ 6개월 이상 장기연체 등 학자금대출 구상채권 또는 기한이익상실채권 등을 보유한 자\r\n     - (구상채권) 정부보증 학자금대출(은행대출보증)\r\n     - (기한이익상실채권) 일반 상환 학자금대출, 취업후 상환 학자금대출(일반상환방식 생활비대출만 가능), 학자금 유예대출(일반 상환 학자금 특별상환유예, 대졸 미취업자 원리금상환 유예, 군복무 중 이자납부 유예), 농어촌출신대학생 학자금융자(2016년도 이후 실행 채무에만 해당)",
  "자활참여자 자립능력(자격증 취득) 지원":
    "자활사업 참여자 중 자격증을 취득하려고 하는 자",
  "대전 1인 창조기업 지원센터 운영":
    "「1인 창조기업 육성에 관한 법률 」 제 2조에 해당하는 1인 창조기업 또는 예비 1인 창조기업(예비창업자)",
};

function detect(title: string) {
  assert.ok(title in TARGETS, `픽스처 없음: ${title}`);
  return detectSpecialTarget({ title, targetDescription: TARGETS[title] });
}

const groupsOf = (title: string) => detect(title)?.groups.map((g) => g.group) ?? [];

test("12-09 일반 회원 상위에 오르던 특수 대상 제도는 모두 한정으로 잡는다", () => {
  assert.deepEqual(groupsOf("북한이탈주민 취업역량 강화 교육비 지원"), ["north_korean_defector"]);
  assert.deepEqual(groupsOf("성매매피해자등의 자활 지원"), ["violence_victim"]);
  assert.deepEqual(groupsOf("발달장애인 자격증 취득비용 지원"), ["disability"]);
  assert.deepEqual(groupsOf("폭력피해자 주거지원"), ["violence_victim"]);
  assert.deepEqual(groupsOf("자활근로(기초, 차상위)"), ["basic_livelihood"]);
  assert.deepEqual(groupsOf("한부모가족복지시설 퇴소자 자립 지원"), ["single_parent"]);
  assert.deepEqual(groupsOf("전역예정군인 취업컨설팅 서비스"), ["military"]);
  assert.deepEqual(groupsOf("(재)광산장학회 장학금"), ["student"]);
  assert.deepEqual(groupsOf("귀농어업인 창업 및 주택수리 지원"), ["farmer"]);
  assert.deepEqual(groupsOf("결혼이민자 자격증 취득 교육비 지원"), ["marriage_migrant"]);
});

test("제목에 없어도 지원대상 머리 항목이 그 집단뿐이면 한정", () => {
  // "▢ 18세 이상 등록 시각장애인 중 … 받은 자로, 효사랑 안마사업 참여 제외 대상에 …" — 긴 덧붙임은 나열로 보지 않는다
  assert.deepEqual(detect("효사랑 안마사업")?.source, "target");
  assert.deepEqual(groupsOf("효사랑 안마사업"), ["disability"]);
  // "15세 이상 등록장애인(취업자 포함)" — 괄호 안 "포함"은 우대 표시가 아니다
  assert.deepEqual(groupsOf("사이버 직업능력개발훈련"), ["disability"]);
  assert.deepEqual(groupsOf("저소득층 자격증 취득수당, 수강료 지원"), ["basic_livelihood"]);
});

test("우대 · 포함 · 취약계층 나열은 한정이 아니다", () => {
  for (const title of [
    "새일여성인턴", // 경력단절여성 및 취업취약계층(결혼이민자, 여성가장 등) 여성
    "지역공동체일자리사업(전환)", // 취업취약계층(저소득층, 장애인, …, 북한이탈주민, …)
    "공공산림가꾸기 일자리 제공(숲가꾸기패트롤, 산림자원조사단)", // … 등을 포함한 취업취약계층 우선 선발
    "청년 행정아르바이트", // ※ 특별선발 : 국민기초생활수급권자, …
    "방문보건서비스", // 독거노인, 다문화가족, 한부모가족, … 등 우선 지원
    "미래 청년 일자리", // - 의무복무 제대군인은 … 42세까지 (덧붙임)
  ]) {
    assert.equal(detect(title), null, title);
  }
});

test("일반 대상과 나란히 쓴 집단은 한정이 아니다", () => {
  for (const title of [
    "돌봄유치원 지원", // 저소득층, 맞벌이, 취업 중인 한부모 가정 자녀 등
    "청년도전지원사업 안내", // 구직단념청년*, 자립준비청년, … 북한이탈청년, …
    "구직청년 면접용 정장 무료 대여", // 미취업 청년 구직자 및 마이스터·특성화 고등학교 3학년 재학생
    "무료 소송대리 서비스(청년미취업자 및 대학생)", // 제목의 "청년미취업자 및 대학생"
    "청년 취업자, 농업인 주거비 지원",
    "서대문행복이룸센터 취∙창업 관련 교육 프로그램 감면", // ○ 수급자 ○ 한부모 … ○ 만65세 이상 고령자
    "장·노 돌봄서비스", // ○ 미취업 장애인 15명 ○ 독거어르신 75명
  ]) {
    assert.equal(detect(title), null, title);
  }
});

test("낱말 일부가 겹쳐도 잡지 않는다(고흥군 + 인, 영농 기술을 배우려는 청년)", () => {
  assert.equal(detect("청년 창업 도전 프로젝트 지원"), null);
  assert.equal(detect("스마트팜 청년창업 보육센터"), null);
  assert.equal(detect("거제시 중장년 재취업 자격증 응시료 지원사업"), null);
});

test("제목의 '면제'는 우대 표시로 보지 않는다 — 그 집단만 받는 채무면제", () => {
  assert.deepEqual(groupsOf("사망·심신장애인 학자금대출 채무면제").sort(), ["disability", "student"]);
});

test("회원 답(해당되는 항목)으로 충족 여부", () => {
  const selfSupport = detect("자활근로(기초, 차상위)")!;
  assert.equal(isSpecialTargetSatisfied(selfSupport, ["basic_livelihood"]), true);
  assert.equal(isSpecialTargetSatisfied(selfSupport, ["none"]), false);
  assert.equal(isSpecialTargetSatisfied(selfSupport, undefined), false);
  // 묻지 않는 집단은 무엇을 답해도 알 수 없다
  const defector = detect("북한이탈주민 취업역량 강화 교육비 지원")!;
  assert.equal(isSpecialTargetSatisfied(defector, ["single_parent", "disability", "basic_livelihood", "veteran"]), false);
  // 여러 집단이 한 제목에 겹치면 모두 해당해야 한다(장애 + 학자금)
  const waiver = detect("사망·심신장애인 학자금대출 채무면제")!;
  assert.equal(waiver.match, "all");
  assert.equal(isSpecialTargetSatisfied(waiver, ["disability"]), false);
  assert.equal(specialTargetLabel(defector), "북한이탈주민");
});

test("줄마다 집단을 나열하면 그중 하나만 해당해도 충족", () => {
  const detection = detectSpecialTarget({ title: "교육비 지원", targetDescription: "○ 국민기초생활수급자\r\n○ 한부모가족대상자\r\n○ 등록 장애인" });
  assert.ok(detection);
  assert.equal(detection.match, "any");
  assert.deepEqual(detection.groups.map((g) => g.group).sort(), ["basic_livelihood", "disability", "single_parent"]);
  assert.equal(isSpecialTargetSatisfied(detection, ["single_parent"]), true);
});

function program(partial: Partial<SupportProgram>): SupportProgram {
  return {
    id: "p",
    title: "t",
    organization: "o",
    summary: "",
    description: "",
    category: "training",
    supportType: "other",
    targetAgeGroups: [],
    targetConditions: [],
    tags: [],
    status: "published",
    isActive: true,
    createdAt: "2026-12-09T00:00:00.000Z",
    updatedAt: "2026-12-09T00:00:00.000Z",
    ...partial,
  } as SupportProgram;
}

test("어드민 맞는 지원금(매칭 엔진)도 한정 대상 제도를 같은 값만큼 내린다", () => {
  const engine = new SimpleRuleBasedMatchingEngine();
  const member = { userId: "u1", ageGroup: "50s", region: "seoul", desiredJobCategories: [], interestTags: [] } as unknown as CareerProfile;
  const common = { targetAgeGroups: ["50s" as const], targetRegions: ["seoul" as const] };
  const general = program({ ...common, id: "g", title: "중장년 자격증 응시료 지원" });
  const special = program({ ...common, id: "s", title: "북한이탈주민 취업역량 강화 교육비 지원", targetDescription: TARGETS["북한이탈주민 취업역량 강화 교육비 지원"] });
  const results = engine.matchSupportProgramsForProfile(member, [special, general], 5);
  assert.equal(results[0].targetId, "g");
  assert.equal(results[0].score, 40);
  // 40 - 40 = 0 은 추천 목록에서 빠진다
  assert.equal(results.length, 1);
  assert.ok(SPECIAL_TARGET_PENALTY >= 40);
});

test("귀농 · 귀어 제도라도 희망자 · 예정자 · 예비 · 계획 중인 지역주민 · 상관없이를 받으면 한정이 아니다", () => {
  for (const title of [
    "귀농 농업창업 및 주택구입지원 사업", // ③ (귀농희망자) … 전입 예정인 자
    "귀어 창업 및 주택구입 지원(융자)", // 귀어업인(희망자 포함)
    "귀농 정착 지원", // 농업관련 창업을 계획 중인 지역주민 및 귀농 귀촌인
    "신규농업인(귀농귀촌) 현장실습 교육", // 귀농 여부 및 지역과 상관없이 · 예비귀농인
    "청년농업인 선도농가 실습지원", // 농업경영 중이거나 준비하고 있는 (예비)청년농
  ]) {
    assert.equal(detect(title), null, title);
  }
  // 이미 전입한 귀농인만 받는 제도는 그대로 한정
  assert.deepEqual(groupsOf("귀농인 교육훈련비 지원"), ["farmer"]);
  assert.deepEqual(groupsOf("귀농어업인 창업 및 주택수리 지원"), ["farmer"]);
});

test("학점은행제 · 평생교육 · 후학습 학습자는 학생 집단이 아니다", () => {
  assert.equal(detect("학점은행제 학습자 학자금대출"), null);
  // 대학생 장학금은 그대로
  assert.deepEqual(groupsOf("(재)광산장학회 장학금"), ["student"]);
});

test("지원대상이 사업주면 제목의 집단보다 먼저 — 개인 회원에게는 한정(사업주·기업)", () => {
  const d = detect("장애인 고용촉진장려금 지원");
  assert.deepEqual(d?.groups.map((g) => g.group), ["employer"]);
  // 장애라고 답한 회원도 사업주 대상 제도는 충족이 아니다
  assert.equal(isSpecialTargetSatisfied(d!, ["disability"]), false);
  // 개인과 나란히 쓴 사업주 · 창업 준비자는 한정 아님
  assert.equal(detect("중장년내일센터"), null);
  assert.equal(detect("대전 1인 창조기업 지원센터 운영"), null);
});

test("놓쳤던 한정 제도: 농업종합자금 · 농업인 소제목 나열 · 거주 줄 다음 대상 · '모두 충족' 조건", () => {
  assert.deepEqual(groupsOf("농업종합자금 지원 (원예, 축산, 가공사업 등)"), ["farmer"]);
  // ○ 농업용 드론 - … 농업인에게 ○ 농업용 지게차 - … 농업인 단체 ○ 곡물건조기 - … 농업인 단체
  assert.deepEqual(groupsOf("농산물 생산비절감 지원"), ["farmer"]);
  // ○ 하남시에 주민등록을 둔 자 ○ 조현병 … 정신건강복지센터 등록 대상자
  assert.deepEqual(groupsOf("희망을 드려요(가족지원사업)"), ["disability"]);
  // □ 다음의 조건을 모두 충족하는 자 ○ 중소기업 재직 ○ 학자금대출 장기연체
  const installment = detect("중소기업 재직자 분할상환약정제도");
  assert.deepEqual(installment?.groups.map((g) => g.group), ["student"]);
  assert.equal(installment?.match, "all");
});

test("이름표: 모두 해당해야 하면 '+', 그중 하나면 '또는'", () => {
  assert.equal(specialTargetLabel(detect("사망·심신장애인 학자금대출 채무면제")!), "장애인 + 학생·학자금 대출자");
  const anyOf = detectSpecialTarget({ title: "교육비 지원", targetDescription: "○ 한부모가족대상자\r\n○ 등록 장애인" })!;
  assert.equal(specialTargetLabel(anyOf), "한부모 가족 또는 장애인");
});

test("어드민 추천 지원금: 감점도 근거에 넣어 점수 = 근거 합(100 상한 전에 감점)", () => {
  const engine = new SimpleRuleBasedMatchingEngine();
  const member = {
    userId: "u1",
    ageGroup: "50s",
    region: "seoul",
    desiredJobCategories: ["care_worker", "office_admin"],
    interestTags: ["자격증", "교육", "취업"],
  } as unknown as CareerProfile;
  const special = program({
    id: "s",
    title: "북한이탈주민 취업역량 강화 교육비 지원",
    targetDescription: TARGETS["북한이탈주민 취업역량 강화 교육비 지원"],
    targetAgeGroups: ["50s"],
    targetRegions: ["seoul"],
    relatedJobCategories: ["care_worker", "office_admin"],
    tags: ["자격증", "교육", "취업"],
  });
  const [result] = engine.matchSupportProgramsForProfile(member, [special], 5);
  // 25 + 15 + 40 + 30 = 110 → 예전엔 100 상한 뒤 −40 = 60, 이제 110 − 40 = 70
  assert.equal(result.score, 70);
  const penalty = result.reasons.find((r) => r.ruleKey === "special_target");
  assert.equal(penalty?.score, -SPECIAL_TARGET_PENALTY);
  assert.equal(penalty?.label, "특정 대상 전용");
  assert.equal(result.reasons.reduce((sum, r) => sum + r.score, 0), result.score);
});

/* 12-10 Opus 리뷰 작은 지적 세 가지 */
test("'다음의 조건을 모두 충족' 아래 제외 · 불가 · 우선 · ※ 줄은 갖춰야 하는 조건이 아니다", () => {
  const head = "□ 다음의 조건을 모두 충족하는 자\r\n  ○ 관내 주민등록을 둔 만 50세 이상 구직자\r\n";
  for (const tail of [
    "  ○ 기초생활수급자는 제외",
    "  ○ 장애인 등록자는 참여 불가",
    "  ○ 한부모 가족 우선 선발",
    "  ※ 국가유공자는 별도 사업으로 지원",
  ]) {
    assert.equal(detectSpecialTarget({ title: "중장년 일자리 지원", targetDescription: head + tail }), null, tail);
  }
  // 갖춰야 하는 줄에 집단이 있으면 그대로 한정
  const required = detectSpecialTarget({ title: "중장년 일자리 지원", targetDescription: head + "  ○ 기초생활수급자 또는 차상위계층" });
  assert.deepEqual(required?.groups.map((g) => g.group), ["basic_livelihood"]);
});

test("'소상공인 사업주'처럼 자영업자 본인이 받는 제도는 사업주 한정이 아니다", () => {
  assert.equal(detectSpecialTarget({ title: "소상공인 경영안정 지원", targetDescription: "○ 관내 소상공인 사업주" }), null);
  assert.equal(detectSpecialTarget({ title: "1인 자영업자 사회보험료 지원", targetDescription: "○ 고용보험에 가입한 1인 자영업 사업주" }), null);
  // 근로자를 고용한 사업주 · 고용촉진 류 제목은 그대로 사업주 한정
  const hired = detectSpecialTarget({ title: "청년 일자리 지원", targetDescription: "○ 청년 근로자를 신규 채용한 관내 사업주" });
  assert.deepEqual(hired?.groups.map((g) => g.group), ["employer"]);
  const promo = detectSpecialTarget({ title: "고령자 고용촉진장려금", targetDescription: "○ 사업주" });
  assert.deepEqual(promo?.groups.map((g) => g.group), ["employer"]);
});

test("농업인 범주 안의 예정자는 한정 그대로, 농업 밖 사람이 들어오는 제도만 열린다", () => {
  // 청년농업인 중 … (예정자 포함) — 경영체 등록 예정인 농업인
  const inside = detectSpecialTarget({
    title: "청년창업농 농지 임차료 지원",
    targetDescription: "○ 만18세~ 50세미만 충주시 거주 청년농업인 중 경영체 등록 5년이하(예정자 포함)",
  });
  assert.deepEqual(inside?.groups.map((g) => g.group), ["farmer"]);
  // 농업법인 취업 · 예비 농업창업 — 농업 밖 사람도 신청
  assert.equal(
    detectSpecialTarget({
      title: "청년농업인 육성지원",
      targetDescription: "사업년도 1월 1일 기준 만 18세이상 ~ 만 40세 미만\r\n- 취업농 : 농업법인 취업 및 예비 농업창업 농업인\r\n- 창업기반구축 : 영농경력 5년 이하, 청년농업인",
    }),
    null,
  );
});
