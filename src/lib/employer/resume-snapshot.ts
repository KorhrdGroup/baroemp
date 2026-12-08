import type { Resume, ResumeSectionCode } from "@/types";
import { resolveShownSections } from "@/lib/resume/shown-sections";
import { regionFromSido } from "./region-from-sido";
import type { ResumeDetailChildren } from "@/lib/repositories/resume-detail-repository";

/**
 * 지원할 때 사장님에게 넘기는 이력서 사본. 제출 뒤 이력서를 고쳐도 사장님이 본 내용은 그대로다.
 * 사진 · 성별은 넘기지 않고, 주소는 시 · 군 · 구까지만 넘긴다(채용 검토에 필요 없고 노출 위험만 크다).
 * 넘기는 항목은 constants.ts 의 directApplyConsentText "보내는 항목"과 하나씩 맞아야 한다(테스트로 고정).
 */
export interface EmployerResumeSnapshot {
  takenAt: string;
  resumeVersion: number;
  title: string;
  name?: string;
  email?: string;
  phone?: string;
  birthDate?: string;
  /** 사는 지역(시 · 도 + 시 · 군 · 구까지). 도로명 · 건물 번호는 뺀다. */
  addressArea?: string;
  summary?: string;
  desiredJobTitle?: string;
  hasNoWorkExperience?: boolean;
  /** 지원자가 이력서에서 경력 칸을 뺐다(빈 경력을 "경력 없음"으로 보이지 않게). */
  experienceHidden?: boolean;
  educations: ResumeDetailChildren["educations"];
  experiences: ResumeDetailChildren["experiences"];
  qualifications: ResumeDetailChildren["qualifications"];
  trainings: ResumeDetailChildren["trainings"];
  skills: ResumeDetailChildren["skills"];
  items: ResumeDetailChildren["items"];
}

/**
 * "충남 서천군 서천읍 군청로 57" → "충남 서천군", "경기 수원시 장안구 ..." → "경기 수원시 장안구".
 * 첫 마디가 시 · 도로 알아볼 수 있을 때만 돌려준다. 띄어쓰기 없는 주소("서울시강남구역삼동123-4")는
 * 어디까지가 지역인지 알 수 없어 상세 주소가 새지 않게 비워 둔다.
 */
export function addressToArea(address?: string): string | undefined {
  const parts = (address ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return undefined;
  const first = parts[0];
  if (first.length > 8 || !regionFromSido(first)) return undefined;
  const area = [first];
  for (const p of parts.slice(1, 3)) {
    if (/[시군구]$/.test(p)) area.push(p);
    else break;
  }
  return area.join(" ");
}

/**
 * 이력서 문서가 싣는 항목만 사본에 담는다(미리보기와 같은 규칙: resolveShownSections).
 * 편집 화면에서 뺀 항목은 DB 에 남아 있어도 사장님께 넘기지 않는다.
 * 기본정보(이름 · 연락처 · 지역 · 희망 직무)는 연락이 되어야 하므로 항상 담는다.
 */
export function buildResumeSnapshot(
  resume: Resume,
  children: ResumeDetailChildren,
  takenAt: Date,
  templateSections?: ResumeSectionCode[] | null,
): EmployerResumeSnapshot {
  const shown = new Set<string>(resolveShownSections(resume.sectionCodes, templateSections));
  const has = (code: string) => shown.has(code);
  const itemTypes = new Set<string>();
  if (has("PROJECT")) itemTypes.add("PROJECT");
  if (has("ACTIVITY")) ["ACTIVITY", "VOLUNTEER", "AWARD", "LANGUAGE"].forEach((t) => itemTypes.add(t));
  return {
    takenAt: takenAt.toISOString(),
    resumeVersion: resume.version,
    title: resume.title,
    name: resume.name,
    email: resume.email,
    phone: resume.phone,
    birthDate: resume.birthDate,
    addressArea: addressToArea(resume.address),
    summary: has("SUMMARY") ? resume.summary : undefined,
    desiredJobTitle: resume.desiredJobTitle,
    hasNoWorkExperience: has("EXPERIENCE") ? resume.hasNoWorkExperience : undefined,
    ...(has("EXPERIENCE") ? {} : { experienceHidden: true }),
    educations: has("EDUCATION") ? children.educations : [],
    experiences: has("EXPERIENCE") ? children.experiences : [],
    qualifications: has("QUALIFICATION") ? children.qualifications : [],
    trainings: has("TRAINING") ? children.trainings : [],
    skills: has("SKILLS") ? children.skills : [],
    items: children.items.filter((i) => itemTypes.has(i.sectionType)),
  };
}
