import type { AIResumeReviewResult, ResumeDetail, ResumeDetailSaveInput, ResumeSectionCode } from "@/types";
import { DEFAULT_SECTION_ORDER, resolveShownSections } from "@/lib/resume/shown-sections";

/*
  앱 이력서 탭(확정안 resume.tsx · cover-letter.tsx, 12/9 10차)이 쓰는 순수 계산. 화면 코드는 features/app-ui/app-resume*.tsx.
  - 목록 카드 딱지("17%만 더 채우면 완성" · "완성했어요"), 날짜("12.05 고침"), 대표를 맨 앞에
  - 자기소개서 남은 문항, 경험뱅크 남은 칸
  - AI 점검 결과: 고칠 곳 줄 세우기(필수 먼저, 점수 영향 순) · 점수(고친 만큼 오름) · 다 고치면 오를 점수
  - 이력서 고치기: 앱 화면이 보여 주는 구역과 순서, 저장할 값(앱에서 안 보이는 칸은 그대로 보낸다)
*/

/** ISO 시각 → 한국 날짜 "12.05"(확정안 카드 날짜). 서버는 UTC 라 그대로 자르면 아침 9시 전이 하루 앞 날짜가 된다 */
export function kstDotDate(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${mm}.${dd}`;
}

/** 이력서 카드 딱지. 100% 면 완성(파랑), 아니면 남은 만큼(회색) */
export function resumeDoneText(completeness: number): { text: string; done: boolean } {
  const pct = Math.max(0, Math.min(100, Math.round(completeness)));
  return pct >= 100 ? { text: "완성했어요", done: true } : { text: `${100 - pct}%만 더 채우면 완성`, done: false };
}

/** 대표를 맨 앞에, 나머지는 받은 순서(최근 고친 순) 그대로 */
export function mainFirst<T extends { isPrimary: boolean }>(list: T[]): T[] {
  return [...list.filter((r) => r.isPrimary), ...list.filter((r) => !r.isPrimary)];
}

/** 자기소개서 카드 딱지. 문항이 없으면(양식 문항이 비었으면) 완성으로 보지 않고 "문항을 골라 주세요" */
export function coverLetterDoneText(total: number, filled: number): { text: string; done: boolean } {
  if (total <= 0) return { text: "문항을 골라 주세요", done: false };
  const left = Math.max(0, total - filled);
  return left === 0 ? { text: "완성했어요", done: true } : { text: `${left}문항만 더 채우면 완성`, done: false };
}

/** 경험 하나에서 아직 안 쓴 칸 수(상황 · 역할 · 한 일 · 결과 넷 중) */
export function experienceLeft(e: { situation?: string; task?: string; action?: string; result?: string }): number {
  return [e.situation, e.task, e.action, e.result].filter((v) => !v?.trim()).length;
}

/* ───────── AI 점검 ───────── */

/** 점검 기준(양식 code)을 앱 두 칸 단추 이름과 한 줄 설명으로(확정안 AGENTS). 모르는 양식은 DB 이름 · 설명 */
const AGENT_SHORT: Record<string, { name: string; why: string }> = {
  STANDARD: { name: "표준 취업", why: "어느 직무에나 맞는 기본 점검" },
  EXPERIENCED: { name: "경력직", why: "쌓아 온 경력이 잘 드러나는지" },
  MIDLIFE: { name: "중장년 재취업", why: "오래 쉰 기간 · 새 직무 도전을 어떻게 쓸지" },
  CARE_WELFARE: { name: "복지 · 돌봄", why: "요양 · 복지 현장에서 보는 것 중심" },
};

export function agentShort(t: { code?: string; name: string; description?: string }): { name: string; why: string } {
  const preset = t.code ? AGENT_SHORT[t.code] : undefined;
  return preset ?? { name: t.name, why: t.description ?? "" };
}

export interface ReviewFix {
  id: string;
  title: string;
  /** 필수(빨강 딱지) */
  must: boolean;
  gain: number;
  /** 고칠 곳 설명(AI comment) */
  hint: string;
  /** AI 가 고친 문장. 있으면 "적용하기", 없으면 "고치러 가기" */
  ai?: string;
  autoFix?: { target: "summary" | "experience_responsibilities" | "experience_achievements"; experienceIndex: number | null; text: string };
  /** 고치러 갈 구역(고치기 화면 sec-…) */
  section: string;
}

/** AI 가 짧은 제목을 안 준 항목(Mock 등)의 기본 제목. 웹 편집기 SECTION_RAIL_TITLES 와 같은 말 */
const FIX_TITLES: Record<string, string> = {
  SUMMARY: "한 줄 소개 정돈",
  EXPERIENCE: "경력 내용 보완",
  EDUCATION: "학력 채우기",
  QUALIFICATION: "자격증 채우기",
  TRAINING: "교육·훈련 채우기",
  SKILLS: "할 수 있는 일 채우기",
};
const APP_SECTIONS = ["BASIC_INFO", "SUMMARY", "EXPERIENCE", "EDUCATION", "QUALIFICATION", "TRAINING", "SKILLS"];

/**
 * 점검 결과의 고칠 곳(웹 편집기 handleReview 와 같은 바꿈). 점수는 AI 값, 없으면 심각도로(필수 10 · 권장 5).
 * 줄 순서: 필수 먼저, 그 안에서 점수 영향 큰 순(확정안 "필수부터 고치면 가장 크게 올라요")
 */
export function reviewFixes(result: Pick<AIResumeReviewResult, "improvements">): ReviewFix[] {
  const fixes = result.improvements.map((imp, i): ReviewFix => {
    const section = String(imp.section);
    return {
      id: `imp-${i}`,
      title: imp.title ?? FIX_TITLES[section] ?? "내용 보완",
      must: imp.severity === "critical",
      gain: Math.max(1, Math.round(imp.gain ?? (imp.severity === "critical" ? 10 : 5))),
      hint: imp.comment,
      ai: imp.autoFix?.text || undefined,
      autoFix: imp.autoFix ?? undefined,
      section: APP_SECTIONS.includes(section) ? section : "BASIC_INFO",
    };
  });
  return fixes
    .map((f, i) => ({ f, i }))
    .sort((a, b) => Number(b.f.must) - Number(a.f.must) || b.f.gain - a.f.gain || a.i - b.i)
    .map(({ f }) => f);
}

/** 점수 막대: 고친 만큼 오른 지금 점수 · 다 고치면 오를 점수(둘 다 100 넘지 않음) · 남은 곳 · 남은 필수 */
export function reviewScore(base: number, fixes: Pick<ReviewFix, "id" | "gain" | "must">[], fixed: string[]) {
  const b = Math.max(0, Math.min(100, Math.round(base)));
  const score = Math.min(100, b + fixes.filter((f) => fixed.includes(f.id)).reduce((s, f) => s + f.gain, 0));
  const projected = Math.min(100, b + fixes.reduce((s, f) => s + f.gain, 0));
  const left = fixes.filter((f) => !fixed.includes(f.id));
  return { score, projected, left: left.length, mustLeft: left.filter((f) => f.must).length };
}

/** 점검 결과 펼친 칸의 "지금" 문장: AI 가 고칠 칸에 지금 적힌 것 */
export function fixCurrentText(detail: Pick<ResumeDetail, "resume" | "experiences">, fix: Pick<ReviewFix, "autoFix">): string {
  const a = fix.autoFix;
  if (!a) return "";
  if (a.target === "summary") return detail.resume.summary?.trim() ?? "";
  const exp = detail.experiences[a.experienceIndex ?? 0];
  if (!exp) return "";
  return (a.target === "experience_responsibilities" ? exp.responsibilities : exp.achievements)?.trim() ?? "";
}

/* ───────── 이력서 고치기 · 저장 ───────── */

/** 앱 고치기 화면이 칸을 그리는 구역. 봉사 · 수상(PROJECT · ACTIVITY)은 그리지 않는다(적힌 것은 저장 때 그대로 보낸다) */
export const APP_EDIT_SECTIONS: ResumeSectionCode[] = ["BASIC_INFO", "SUMMARY", "EXPERIENCE", "EDUCATION", "QUALIFICATION", "TRAINING", "SKILLS"];

/**
 * 이 이력서가 담은 구역 중 앱이 그리는 것, 이력서 순서대로. 기본정보는 늘 맨 위.
 * 한 줄 소개만 맨 아래로 내린다(12/10 피드백): "내 경력으로 문장 만들기"가 경력 · 자격 · 스킬을 읽어 쓰는데
 * 그 칸들보다 위에 있어, 아무것도 적기 전에 누르게 됐다. 적는 순서만 바꾼 것이고 미리보기 · 인쇄 순서는 그대로다
 */
export function appEditSections(sectionCodes?: ResumeSectionCode[] | null, templateSections?: ResumeSectionCode[] | null): ResumeSectionCode[] {
  const shown = resolveShownSections(sectionCodes, templateSections).filter((c) => APP_EDIT_SECTIONS.includes(c) && c !== "BASIC_INFO");
  const order = [...new Set(shown)];
  return ["BASIC_INFO", ...order.filter((c) => c !== "SUMMARY"), ...order.filter((c) => c === "SUMMARY")];
}

/** 항목 빼기: 이 이력서가 지금 싣는 항목(고른 것이 없으면 양식의 항목)에서 하나를 뺀 목록. 적어 둔 내용은 지우지 않는다 */
export function withoutSection(code: ResumeSectionCode, sectionCodes?: ResumeSectionCode[] | null, templateSections?: ResumeSectionCode[] | null): ResumeSectionCode[] {
  return resolveShownSections(sectionCodes, templateSections).filter((c) => c !== code);
}

/** 뺀 항목 다시 담기: 기본 순서에서 제 뒤에 오는 항목 앞에 넣는다(없으면 맨 뒤). 이미 있으면 그대로 */
export function withSection(code: ResumeSectionCode, sectionCodes?: ResumeSectionCode[] | null, templateSections?: ResumeSectionCode[] | null): ResumeSectionCode[] {
  const shown = resolveShownSections(sectionCodes, templateSections);
  if (shown.includes(code)) return shown;
  const rank = (c: ResumeSectionCode) => DEFAULT_SECTION_ORDER.indexOf(c);
  const at = shown.findIndex((c) => rank(c) > rank(code));
  return at < 0 ? [...shown, code] : [...shown.slice(0, at), code, ...shown.slice(at)];
}

/** 앱이 그릴 수 있는데 지금 빠져 있는 항목(다시 담기 단추) */
export function removedSections(sectionCodes?: ResumeSectionCode[] | null, templateSections?: ResumeSectionCode[] | null): ResumeSectionCode[] {
  const shown = resolveShownSections(sectionCodes, templateSections);
  return APP_EDIT_SECTIONS.filter((c) => c !== "BASIC_INFO" && !shown.includes(c));
}

/** 입사 · 취득 연월은 달까지만 받는다. DB date(YYYY-MM-DD)를 month 칸에 맞게 자른다 */
export function toMonth(value?: string): string {
  return value ? value.slice(0, 7) : "";
}

/** month 칸(YYYY-MM)은 1일로 맞춰 DB date 에 넣는다 */
export function toDbDate(value?: string): string | undefined {
  if (!value) return undefined;
  return value.length === 7 ? `${value}-01` : value;
}

/** "2020.03 ~ 2024.02" · "2024.04 ~ 지금" */
export function periodText(start?: string, end?: string, isCurrent?: boolean): string {
  const dot = (v?: string) => (v ? v.slice(0, 7).replace("-", ".") : "");
  const s = dot(start);
  const e = isCurrent ? "지금" : dot(end);
  if (!s && !e) return "";
  return `${s} ~ ${e}`.trim();
}

/** 만 나이(생일이 안 지났으면 한 살 뺀다) */
export function koreanAge(birthDate: string, now = new Date()): number {
  const birth = new Date(birthDate);
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age -= 1;
  return Math.max(0, age);
}

/** 저장 서버 액션(saveResumeAction)에 넘기는 값. 소유자(userId)는 서버가 채운다 */
export type AppResumeSaveInput = Omit<ResumeDetailSaveInput, "resume"> & {
  resume: Omit<ResumeDetailSaveInput["resume"], "userId"> & { id: string };
};

/** 앱에서 방금 더한 줄(id 가 new- 로 시작)인지 */
const isNewRow = (x: { id?: string }) => Boolean(x.id?.startsWith("new-"));

/**
 * 앱에서 방금 더하고 아무것도 안 적은 줄만 뺀 이력서. DB 에서 온 줄은 칸이 비어 보여도 그대로 둔다 —
 * 웹 편집기는 회사명 없이 직책 · 기간만 적은 경력 같은 줄도 저장하므로, 빼면 하위 목록 통째 바꾸기에서 지워진다(12/9 리뷰).
 * 완성도 · 채움 표시도 이 값으로 센다(빈 줄만 더해 "채움"이 됐다가 저장 뒤 사라지지 않게)
 */
export function dropEmptyNewRows(detail: ResumeDetail): ResumeDetail {
  const keep = <T extends { id?: string }>(rows: T[], hasText: (x: T) => unknown) => rows.filter((x) => !isNewRow(x) || hasText(x));
  return {
    ...detail,
    // 날짜 · 졸업 상태 · "지금 다니고 있어요"만 골라도 적은 줄로 친다(조용히 빠지지 않게)
    educations: keep(detail.educations, (e) => e.schoolName?.trim() || e.educationType || e.major?.trim() || e.graduationStatus || e.admissionDate || e.graduationDate),
    experiences: keep(
      detail.experiences,
      (e) => e.companyName?.trim() || e.responsibilities?.trim() || e.position?.trim() || e.achievements?.trim() || e.startDate || e.endDate || e.isCurrent,
    ),
    qualifications: keep(detail.qualifications, (q) => q.name?.trim() || q.issuer?.trim() || q.acquiredAt),
    trainings: keep(detail.trainings, (t) => t.courseName?.trim() || t.institution?.trim() || t.startDate || t.endDate),
    skills: keep(detail.skills, (s) => s.name?.trim()),
  };
}

/**
 * 지금 이력서 전체를 저장 값으로. 앱 화면이 고치는 칸(제목 · 이름 · 연락처 · 희망 · 소개 · 경력 없음)만 resume 에 싣고
 * (서버는 보낸 칸만 바꾼다 — 사진 · 주소 · 생년월일 · 담은 항목 순서는 그대로), 하위 목록은 통째로 바꾸므로
 * 앱에서 안 보이는 칸(부서 · 직책 · 성과 · 전공 · 봉사 · 수상 등)까지 그대로 보낸다. 앱에서 방금 더한 빈 줄만 뺀다(dropEmptyNewRows).
 */
export function toSaveInput(input: ResumeDetail): AppResumeSaveInput {
  const detail = dropEmptyNewRows(input);
  const r = detail.resume;
  const strip = <T extends { id?: string; resumeId?: string }>(x: T) => {
    const rest: Record<string, unknown> = { ...x };
    delete rest.id;
    delete rest.resumeId;
    return rest as Omit<T, "id" | "resumeId">;
  };
  return {
    resume: {
      id: r.id,
      title: r.title,
      summary: r.summary ?? "",
      desiredJobTitle: r.desiredJobTitle ?? "",
      desiredRegion: r.desiredRegion ?? "",
      name: r.name ?? "",
      email: r.email ?? "",
      phone: r.phone ?? "",
      hasNoWorkExperience: r.hasNoWorkExperience ?? false,
      // 담은 항목: 앱 고치기에서 항목을 빼고 다시 담는다(12/10). 손대지 않았으면 읽은 값 그대로
      sectionCodes: r.sectionCodes ?? [],
      // 증명사진: 앱 고치기에서도 넣고 뺀다(웹 편집기와 같은 칸, "" = 빼기)
      photoUrl: r.photoUrl ?? "",
    },
    educations: detail.educations.map((e, i) => ({ ...strip(e), schoolName: e.schoolName ?? "", admissionDate: toDbDate(e.admissionDate), graduationDate: toDbDate(e.graduationDate), orderIndex: i })),
    experiences: detail.experiences.map((e, i) => ({ ...strip(e), companyName: e.companyName ?? "", startDate: toDbDate(e.startDate), endDate: e.isCurrent ? undefined : toDbDate(e.endDate), orderIndex: i })),
    qualifications: detail.qualifications.map((q, i) => {
        const x = strip(q);
        delete (x as { userQualificationId?: string }).userQualificationId;
        return { ...x, acquiredAt: toDbDate(q.acquiredAt), orderIndex: i };
      }),
    trainings: detail.trainings.map((t, i) => ({ ...strip(t), orderIndex: i })),
    skills: detail.skills.map((s, i) => ({ ...strip(s), orderIndex: i })),
    items: detail.items.map((it, i) => ({ ...strip(it), orderIndex: i })),
  };
}

/** AI 점검의 "적용하기": AI 가 고친 문장을 그 칸에 넣은 이력서. 칸을 못 찾으면 null */
export function applyAutoFix(detail: ResumeDetail, fix: NonNullable<ReviewFix["autoFix"]>): ResumeDetail | null {
  if (fix.target === "summary") return { ...detail, resume: { ...detail.resume, summary: fix.text } };
  const i = fix.experienceIndex ?? 0;
  if (!detail.experiences[i]) return null;
  const field = fix.target === "experience_responsibilities" ? "responsibilities" : "achievements";
  return { ...detail, experiences: detail.experiences.map((e, k) => (k === i ? { ...e, [field]: fix.text } : e)) };
}
