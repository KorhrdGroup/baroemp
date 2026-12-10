import { MAX_CERT_PICK } from "./use-places";
/**
 * 교육포인트 「자격증 발급비」로 고를 수 있는 자격증 — 한직훈(한평생직업훈련) 자격증 목록 82개 (2026-12-10 사용자가 준 목록 그대로).
 * 회원이 고른 이름이 오피스 민간자격증 → 학점연계 신청의 「신청 자격증」에 들어간다(오피스는 "1급"·띄어쓰기를 무시하고 한직훈 과정과 맞춘다).
 * 서버 액션이 이 목록에 있는 이름만 받는다. 순수 값만 둔다(화면 · 서버 함께 쓴다, 테스트: cert-list.test.ts).
 */

export interface CertGroup {
  /** 분류 이름(화면 칩) */
  label: string;
  certs: readonly string[];
}

export const CERT_GROUPS: readonly CertGroup[] = [
  { label: "IT", certs: ["디지털리터러시지도사", "디지털중독예방지도사", "디지털튜터", "프롬포트전문가1급"] },
  {
    label: "강사",
    certs: ["ESG경영평가사", "ESG인증평가사", "데이터라벨러", "보험심사관리사", "부동산권리분석사", "세차관리사", "유튜브크리에이터", "집합건물관리사"],
  },
  { label: "공예", certs: ["아동공예지도자 8종 공예과정", "종이접기지도사", "클레이아트지도사"] },
  { label: "독서", certs: ["독서논술지도사1급", "독서심리상담사", "독서지도사"] },
  { label: "마케팅", certs: ["SNS마케팅전문가", "마케팅기획전문가"] },
  { label: "반려동물", certs: ["강아지산책전문가", "동물병원코디네이터", "반려동물관리사", "반려동물행동상담지도사"] },
  {
    label: "병원 · 건강",
    certs: ["병원원무행정전문가", "병원코디네이터1급", "산모신생아건강관리사", "산후관리사", "운동처방전문가", "치과병원코디네이터"],
  },
  { label: "뷰티", certs: ["메이크업코디네이터", "조향사[향수디자이너]", "피부미용코디네이터", "헤어코디네이터"] },
  {
    label: "실버 · 돌봄",
    certs: [
      "간병사",
      "노인돌봄생활지원사",
      "도시농업전문가",
      "병원동행매니저",
      "생활지원사",
      "실버보드게임지도사",
      "실버인지활동지도사",
      "실버케어지도사",
      "유품정리사",
      "은퇴설계전문가",
      "정원관리사",
    ],
  },
  {
    label: "심리상담",
    certs: [
      "가족상담사",
      "노인심리상담사",
      "다문화심리상담사",
      "명리심리상담사",
      "미술심리상담사",
      "심리분석사1급",
      "심리상담사",
      "아동미술심리상담사",
      "아동심리상담사",
      "음악심리상담사",
      "타로심리상담사",
    ],
  },
  {
    label: "아동 · 진로",
    certs: [
      "동화구연지도사",
      "방과후돌봄교실지도사",
      "방과후아동지도사",
      "방과후학교지도사",
      "베이비시터",
      "손유희지도사",
      "아동미술지도사",
      "아동요리지도사1급",
      "인형극공연지도사",
      "초등돌봄전담사",
      "코딩지도사",
    ],
  },
  { label: "안전", certs: ["교통안전지도사", "등하원보호사", "안전관리사/안전교육지도사", "학교안전지도사", "학교폭력예방상담사"] },
  {
    label: "진로 · 사회복지",
    certs: ["(지역)아동교육지도사", "부모교육상담사", "자기주도학습지도사", "자원봉사지도사1급", "진로적성상담사 & 진로직업상담사"],
  },
  { label: "커피", certs: ["바리스타"] },
  { label: "환경", certs: ["방역관리사", "영농형태양광전문가", "자원순환관리사", "환경관리전문가"] },
];

/** 자격증 이름 전부(목록 순서) */
export const ALL_CERTS: readonly string[] = CERT_GROUPS.flatMap((g) => g.certs);

/** 목록에 있는 자격증 이름인지(앞뒤 공백은 무시) */
export function isCertName(v: unknown): v is string {
  return typeof v === "string" && ALL_CERTS.includes(v.trim());
}

/** 찾기 — 띄어쓰기 · 대소문자를 무시하고 이름에 든 글자로. 빈 찾기면 전부 */
export function searchCerts(query: string, groups: readonly CertGroup[] = CERT_GROUPS): CertGroup[] {
  const q = query.replace(/\s+/g, "").toLowerCase();
  if (!q) return groups.map((g) => ({ ...g }));
  return groups
    .map((g) => ({ label: g.label, certs: g.certs.filter((c) => c.replace(/\s+/g, "").toLowerCase().includes(q)) }))
    .filter((g) => g.certs.length > 0);
}

// 한 번 신청에 고를 수 있는 자격증 수는 use-places.ts(오류 문구와 함께 두려고) — 여기서도 그대로 내보낸다
export { MAX_CERT_PICK };

/**
 * 서버가 받는 자격증 목록 검사 — 1~10개, 모두 목록에 있는 이름, 겹치면 하나로(고른 순서 유지). 틀리면 null.
 */
export function normalizeCertNames(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const raw of v) {
    if (!isCertName(raw)) return null;
    const name = raw.trim();
    if (!out.includes(name)) out.push(name);
  }
  return out.length >= 1 && out.length <= MAX_CERT_PICK ? out : null;
}
