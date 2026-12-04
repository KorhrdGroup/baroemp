/*
  권할 상품 맞추기(순수 함수). 2026-12-04 이사님 요청 "상품 중심":
  관리자가 상품(연결 직업 · 필요 학력 · 보유 자격 조건 · 기간 · 가격 · 국비)을 등록하면 회원 조건과 맞춰 자동으로 권한다.
  영업 리드(1번) · 업셀링 분류(6번) · 회원 상세(13번)가 모두 이 함수를 쓴다 → 세 화면이 같은 상품을 권한다.
*/

export type MinEducation = "none" | "high_school" | "associate" | "bachelor";
export type Funding = "yes" | "no" | "partial" | "unknown";

export interface SalesProduct {
  id: string;
  name: string;
  summary: string;
  linkedOccupations: string[];
  minEducation: MinEducation;
  requiredQualifications: string[];
  excludedQualifications: string[];
  requiresExistingStudent: boolean;
  durationNote: string;
  priceNote: string;
  funding: Funding;
  fundingNote: string;
  sortOrder: number;
  active: boolean;
}

export const MIN_EDUCATION_LABELS: Record<MinEducation, string> = {
  none: "학력 무관",
  high_school: "고졸 이상",
  associate: "전문학사 이상",
  bachelor: "학사 이상",
};

export const FUNDING_LABELS: Record<Funding, string> = {
  yes: "국비 가능",
  no: "국비 불가",
  partial: "일부 · 조건부",
  unknown: "확인 필요",
};

/** career_profiles.education_level(src/types/common.ts EducationLevel) → 비교용 단계 */
const EDUCATION_RANK: Record<string, number> = {
  below_high_school: 0,
  high_school: 1,
  college_2y: 2,
  university_4y: 3,
  graduate: 4,
};
const MIN_RANK: Record<MinEducation, number> = { none: 0, high_school: 1, associate: 2, bachelor: 3 };
export const EDUCATION_SHORT: Record<string, string> = {
  below_high_school: "고졸 미만",
  high_school: "고졸",
  college_2y: "전문대졸",
  university_4y: "대졸",
  graduate: "대학원졸",
};

export interface ProductMember {
  /** 직업진단 1순위 추천 직업 */
  topOccupation?: string;
  topScore?: number;
  heldQualifications: string[];
  educationLevel?: string | null;
  /**
   * 직업진단 필수 문항 "교육 의향"을 직접 답한 값(high · short · none).
   * "none"(교육 없이 바로)이면 교육 상품을 권하지 않고(8번), 답이 없으면 먼저 의향부터 확인하게 권하지 않는다(7번).
   * 업셀링이 성향 점수로 추정한 값은 넘기지 않는다 — 추정으로 상품을 권하면 영업 리드와 업셀링이 서로 달라진다.
   */
  trainingIntent?: string | null;
  /** 한평생 오피스 기존 수강생 여부(연동 전에는 undefined) */
  isExistingStudent?: boolean;
}

export interface ProductMatch {
  product: SalesProduct;
  /** "사회복지사 2급 · 요양보호사 보유, 복지 관심, 전문대졸" 같은 이유 한 줄의 조각들 */
  reasons: string[];
  /** 확인이 필요한 점(학력 정보 없음 등). 추천은 하되 영업이 확인할 것. */
  cautions: string[];
}

/** "사회복지사 2급" → { base: "사회복지사", grade: "2급" }. 띄어쓰기 · "(우대)" 는 무시한다. */
function splitGrade(name: string): { base: string; grade?: string } {
  const n = name.replace(/\(우대\)/g, "").replace(/\s+/g, "");
  const m = n.match(/^(.+?)(\d급)$/);
  return m ? { base: m[1], grade: m[2] } : { base: n };
}

/**
 * 같은 자격인지. 이름(등급 뺀 것)이 같고, 둘 다 등급이 있으면 등급도 같아야 한다.
 * "요양보호사" ↔ "요양보호사 1급" 은 같다고 보고, "사회복지사 1급" ↔ "사회복지사 2급" 은 다르다.
 * 회원이 직접 적은 "사회복지사 2급 준비 중" · "2급" 같은 글은 보유로 보지 않는다.
 */
export function sameQualification(a: string, b: string): boolean {
  const x = splitGrade(a);
  const y = splitGrade(b);
  if (!x.base || x.base !== y.base) return false;
  return !x.grade || !y.grade || x.grade === y.grade;
}

function holds(held: string[], name: string): boolean {
  return held.some((h) => sameQualification(h, name));
}

/** 회원에게 맞는 상품을 권할 순서대로 돌려준다(없으면 빈 배열). */
export function matchProducts(member: ProductMember, products: SalesProduct[]): ProductMatch[] {
  if (member.trainingIntent !== "high" && member.trainingIntent !== "short") return [];
  const occ = member.topOccupation?.trim();
  if (!occ) return [];
  const out: ProductMatch[] = [];
  for (const p of [...products].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))) {
    if (!p.active) continue;
    if (!p.linkedOccupations.some((o) => o.trim() === occ)) continue;
    if (p.excludedQualifications.some((q) => holds(member.heldQualifications, q))) continue;
    if (!p.requiredQualifications.every((q) => holds(member.heldQualifications, q))) continue;
    if (p.requiresExistingStudent && member.isExistingStudent !== true) continue;

    const cautions: string[] = [];
    const rank = member.educationLevel ? EDUCATION_RANK[member.educationLevel] : undefined;
    if (p.minEducation !== "none") {
      if (rank == null) cautions.push(`학력 확인 필요(${MIN_EDUCATION_LABELS[p.minEducation]})`);
      else if (rank < MIN_RANK[p.minEducation]) continue;
    }

    const reasons: string[] = [];
    const held = member.heldQualifications.filter(Boolean);
    if (held.length) reasons.push(`${held.slice(0, 2).join(" · ")} 보유`);
    reasons.push(`${occ} 추천${member.topScore != null ? ` ${member.topScore}점` : ""}`);
    if (member.educationLevel && EDUCATION_SHORT[member.educationLevel]) reasons.push(EDUCATION_SHORT[member.educationLevel]);
    out.push({ product: p, reasons, cautions });
  }
  return out;
}

/** 화면 · 엑셀에 쓰는 한 줄: "사회복지사 2급 · 요양보호사 보유, 사회복지사 추천 82점, 전문대졸" */
export function productLine(m: ProductMatch): string {
  return `${m.product.name} · ${m.reasons.join(", ")}`;
}
