import { fakeSpot, type Row } from "./data";

/*
  확정안 지도의 "장소 고르기"(12/7): 판 위 그림 여덟 칸을 당근 동네지도처럼 지도에 띄울 것으로 바꾼다.
  첫 칸은 공고, 나머지는 취업에 도움 되는 곳. 이름 · 자리 · 하는 일은 모두 시안용으로 지어낸 값이다(실제 기관이 아님).
  지도(MapScreen)는 공고 줄(Row)을 받으므로, 장소도 Row 모양으로 바꿔 넘긴다. 급여가 비어 핀에 말풍선이 붙지 않는다.
*/
export const PLACE_KINDS = [
  { id: "jobs", label: "공고" },
  { id: "center", label: "고용센터" },
  { id: "saeil", label: "새일센터" },
  { id: "training", label: "직업훈련", noun: "직업훈련 기관" },
  { id: "exam", label: "시험장" },
  { id: "senior", label: "시니어클럽" },
  { id: "welfare", label: "복지관" },
  { id: "office", label: "주민센터" },
] as const;

export interface Place {
  id: string;
  kind: string;
  name: string;
  district: string;
  dong: string;
  /** 여기서 하는 일 */
  what: string;
  open: string;
}

const WEEKDAY = "평일 09:00~18:00";
const P = (kind: string, name: string, district: string, dong: string, what: string, open = WEEKDAY): Place => ({ id: `place-${kind}-${name}`, kind, name, district, dong, what, open });

export const PLACES: Place[] = [
  P("center", "수원 고용센터", "권선구", "권선동", "실업급여 · 취업 상담 · 내일배움카드 발급"),
  P("center", "영통 취업지원센터", "영통구", "매탄동", "취업 상담 · 이력서 함께 쓰기"),
  P("saeil", "영통 새일센터", "영통구", "영통동", "경력이 끊긴 여성 취업 상담 · 직업 교육 · 인턴 연결"),
  P("saeil", "팔달 새일센터", "팔달구", "인계동", "경력이 끊긴 여성 취업 상담 · 집단 상담 프로그램"),
  P("training", "매탄 요양보호사 교육원", "영통구", "매탄동", "요양보호사 자격 교육(내일배움카드)", "평일 09:00~21:00"),
  P("training", "인계 직업전문학교", "팔달구", "인계동", "사무 · 회계 · 컴퓨터 교육(내일배움카드)", "평일 09:00~22:00"),
  P("training", "권선 조리학원", "권선구", "세류동", "한식 · 양식 조리사 자격 교육", "평일 10:00~21:00"),
  P("training", "장안 건물관리 교육원", "장안구", "정자동", "건물 청소 · 시설 관리 교육"),
  P("exam", "수원 자격시험장", "권선구", "탑동", "국가기술자격 필기 · 실기 시험", "시험 날만 열어요"),
  P("exam", "영통 요양보호사 시험장", "영통구", "원천동", "요양보호사 자격시험", "시험 날만 열어요"),
  P("senior", "영통 시니어클럽", "영통구", "망포동", "60세 이상 어르신 일자리 · 사회활동 연결"),
  P("senior", "장안 시니어클럽", "장안구", "조원동", "60세 이상 어르신 일자리 · 공익 활동"),
  P("welfare", "매탄 종합사회복지관", "영통구", "매탄동", "취업 상담 · 무료 컴퓨터 강좌"),
  P("welfare", "팔달 노인복지관", "팔달구", "우만동", "어르신 취업 상담 · 평생 교육"),
  P("welfare", "권선 종합사회복지관", "권선구", "곡반정동", "취업 상담 · 자격증 공부방"),
  P("center", "광교 일자리센터", "영통구", "이의동", "구인 공고 안내 · 동행 면접"),
  P("saeil", "광교 여성 일자리센터", "영통구", "하동", "여성 취업 상담 · 직업 교육"),
  P("training", "영통 컴퓨터 직업학원", "영통구", "영통동", "컴퓨터활용능력 · 사무 교육(내일배움카드)", "평일 09:00~22:00"),
  P("training", "망포 조리학원", "영통구", "망포동", "한식 조리사 자격 교육", "평일 10:00~21:00"),
  P("exam", "광교 자격시험장", "영통구", "이의동", "국가기술자격 필기 시험", "시험 날만 열어요"),
  P("senior", "광교 어르신 일자리센터", "영통구", "하동", "60세 이상 어르신 일자리 연결"),
  P("welfare", "영통 노인복지관", "영통구", "영통동", "어르신 취업 상담 · 평생 교육"),
  P("office", "매탄1동 행정복지센터", "영통구", "매탄동", "공공 일자리 신청 · 서류 발급"),
  P("office", "영통1동 행정복지센터", "영통구", "영통동", "공공 일자리 신청 · 서류 발급"),
  P("office", "인계동 행정복지센터", "팔달구", "인계동", "공공 일자리 신청 · 서류 발급"),
  P("office", "권선1동 행정복지센터", "권선구", "권선동", "공공 일자리 신청 · 서류 발급"),
];

export const placeLabel = (kind: string) => PLACE_KINDS.find((k) => k.id === kind)?.label ?? "";
/** 글에 넣는 이름("이 근처 직업훈련 기관 4곳") */
export const placeNoun = (kind: string) => {
  const k = PLACE_KINDS.find((x) => x.id === kind);
  return k ? ("noun" in k ? k.noun : k.label) : "";
};
/** 받침에 맞춘 "이/가" */
export const iGa = (word: string) => {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return `${word}${c >= 0 && c < 11172 && c % 28 ? "이" : "가"}`;
};
export const placeById = new Map(PLACES.map((p) => [p.id, p]));

/** 지도에 넘길 줄. 동네(d) · 검색어(q)로 거른다. 핀 그림은 CategoryIcon 의 "place:종류". */
export function placeRows(kind: string, d: string, q: string): Row[] {
  return PLACES.filter((p) => p.kind === kind && (d === "all" || p.district === d) && (!q || `${p.name} ${p.what}`.includes(q))).map((p) => ({
    id: p.id,
    title: p.name,
    company: p.name,
    district: p.district,
    salaryType: "",
    salary: "",
    deadline: "",
    urgent: false,
    age: 0,
    category: `place:${p.kind}`,
    workType: "",
    beginner: false,
    left: 9999,
    hours: "",
    band: null,
    short: false,
    days: "",
    place: `${p.district} ${p.dong}`,
    source: "",
    isPublic: false,
    ...fakeSpot(p.id, p.district),
  }));
}
