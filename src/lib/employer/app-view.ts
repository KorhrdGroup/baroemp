/*
  앱 사장님 화면(확정안 boss.tsx, 2026-12-10 대조표 1장)에 넘기는 값 만들기. 순수 함수라 서버 · 브라우저 어디서나 쓴다.
  화면 모양(src/features/app-ui/app-boss-*.tsx)과 데이터(services/employer/*)를 떼어 두려고, 화면은 여기서 만든 평범한 값만 받는다.
  디자인이 바뀌면 화면 파일만 갈아 끼우고 이 파일 · 서비스 · 액션은 그대로 둔다.
  테스트: app-view.test.ts
*/
import { APP_JOB_CATEGORIES } from "@/lib/app-shell/app-job-categories";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { EMPLOYER_SALARY_TYPES, EMPLOYER_WORK_TYPES } from "./job-post";
import { canApply } from "./rules";
import { PENDING_REVIEW } from "./constants";
import type { EmployerResumeSnapshot } from "./resume-snapshot";
import type { Job } from "@/types";

const DAY_MS = 86_400_000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 사장님 직종 여덟 칸: 앱 일곱 묶음(확정안 차례 · 짧은 이름) + 기타. key 는 공고 폼 categoryKey 값 그대로 */
export const BOSS_CATEGORIES: { id: string; label: string }[] = [
  ...APP_JOB_CATEGORIES.map((c) => ({ id: c.key, label: c.label })),
  { id: "other", label: "기타" },
];

export function bossCategoryLabel(key: string): string {
  return (
    BOSS_CATEGORIES.find((c) => c.id === key)?.label ?? JOB_CATEGORY_GROUPS.find((g) => g.key === key)?.label ?? "기타"
  );
}

/** 사장님 공고의 직종 key. 공고는 묶음의 첫 코드로 저장된다(job-post.ts jobCategoryFromKey). 모르면 기타 */
export function bossCategoryOf(jobCategory: string | undefined): string {
  return JOB_CATEGORY_GROUPS.find((g) => g.prefixes[0] === jobCategory)?.key ?? "other";
}

/** ?cat= 값이 사장님 직종 칸에 있는 값일 때만 받는다(웹 묶음 key 도 공고 폼에서 고를 수 있어 받는다). */
export function pickBossCategory(value: string | undefined): string {
  if (!value) return "";
  if (BOSS_CATEGORIES.some((c) => c.id === value) || JOB_CATEGORY_GROUPS.some((g) => g.key === value)) return value;
  return "";
}

/* ---------- 날짜 ---------- */

/** 한국 날짜 "2026-12-10" */
export function kstYmd(at: Date): string {
  return new Date(at.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 오늘(한국 날짜)에서 days 날 뒤 "YYYY-MM-DD" */
export function ymdAfterDays(now: Date, days: number): string {
  return kstYmd(new Date(now.getTime() + days * DAY_MS));
}

/** "2026-12-24" 또는 ISO → "12월 24일". 읽을 수 없으면 받은 글자 그대로 */
export function monthDayLabel(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : value;
}

/** 마감일(YYYY-MM-DD)까지 남은 날(한국 날짜끼리). 오늘이면 0, 지났으면 음수 */
export function daysUntil(ymd: string, now: Date): number {
  return Math.round((Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`) - Date.parse(`${kstYmd(now)}T00:00:00Z`)) / DAY_MS);
}

/** 마감 칩(확정안 DUE): 1주 · 2주 · 한 달 뒤. 마감일은 60일 안이라(DEADLINE_MAX_DAYS) 셋 다 고를 수 있다 */
export const DEADLINE_CHIPS = [
  { label: "1주 뒤", days: 7 },
  { label: "2주 뒤", days: 14 },
  { label: "한 달 뒤", days: 30 },
] as const;

/** 지원 시각 "오늘 오전 10:12" · "어제 오후 4:30" · "12월 7일"(한국 시각) */
export function appliedLabel(iso: string, now: Date): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const at = new Date(ms + KST_OFFSET_MS);
  const day = at.toISOString().slice(0, 10);
  const today = kstYmd(now);
  const yesterday = kstYmd(new Date(now.getTime() - DAY_MS));
  const h = at.getUTCHours();
  const time = `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(at.getUTCMinutes()).padStart(2, "0")}`;
  if (day === today) return `오늘 ${time}`;
  if (day === yesterday) return `어제 ${time}`;
  return monthDayLabel(day);
}

/* ---------- 공고 ---------- */

/** open 게시 중 · pending 확인 대기(마감 전) · hidden 숨김(신고 · 관리자 등) · closed 마감 */
export type BossJobState = "open" | "pending" | "hidden" | "closed";

export function bossJobState(
  job: Pick<Job, "isActive" | "hiddenReason" | "applyDeadline" | "externalSource" | "closedAt">,
  now: Date,
): BossJobState {
  if (canApply(job, now)) return "open";
  if (job.hiddenReason === PENDING_REVIEW) {
    // 확인 대기이면서 아직 마감 전이면 사장님 눈에는 "게시 중" 묶음(웹 보드 isPendingLive 와 같은 기준)
    return !job.closedAt && canApply({ ...job, isActive: true, hiddenReason: undefined }, now) ? "pending" : "closed";
  }
  if (job.hiddenReason) return "hidden";
  return "closed";
}

/** 게시 중 묶음(게시 중 + 확인 대기). 나머지(마감 · 숨김)는 마감 묶음 */
export function isLiveState(state: BossJobState): boolean {
  return state === "open" || state === "pending";
}

export interface BossJobCard {
  id: string;
  title: string;
  categoryKey: string;
  categoryLabel: string;
  /** "시급 10,320원" */
  payText: string;
  /** "월~금 · 09:00~13:00" (없으면 근무 형태) */
  workText: string;
  workTypeLabel: string;
  /** "경기 수원시" */
  placeText: string;
  /** "12월 24일" (없으면 "") */
  deadlineText: string;
  state: BossJobState;
  /**
   * 다시 올리기를 보여 줄지. 숨김 · 확인 대기 글(hiddenReason 있음)은 마감일이 지나도 다시 올릴 수 없다
   * (서버 reopenEmployerJob 이 거절 — 웹 보드 canReopen={!job.hiddenReason} 과 같게).
   */
  canReopen: boolean;
  applicantCount: number;
  newCount: number;
  midlifeWelcome: boolean;
  careerAny: boolean;
}

function payText(job: Pick<Job, "salaryType" | "salaryMin" | "salaryText">): string {
  const label = EMPLOYER_SALARY_TYPES.find((t) => t.key === job.salaryType)?.label;
  if (label && job.salaryMin) return `${label} ${job.salaryMin.toLocaleString("ko-KR")}원`;
  return job.salaryText ?? "";
}

export function toBossJobCard(
  item: { job: Job; applicantCount: number; newCount: number },
  now: Date,
  placeText = "",
): BossJobCard {
  const { job } = item;
  const categoryKey = bossCategoryOf(job.jobCategory);
  const workTypeLabel = EMPLOYER_WORK_TYPES.find((t) => t.key === job.workType)?.label ?? "";
  return {
    id: job.id,
    title: job.title,
    categoryKey,
    categoryLabel: bossCategoryLabel(categoryKey),
    payText: payText(job),
    workText: [job.workDays, job.workHours].filter(Boolean).join(" · ") || workTypeLabel,
    workTypeLabel,
    placeText,
    deadlineText: job.applyDeadline ? monthDayLabel(job.applyDeadline) : "",
    state: bossJobState(job, now),
    canReopen: !job.hiddenReason,
    applicantCount: item.applicantCount,
    newCount: item.newCount,
    midlifeWelcome: Boolean(job.recommendedAgeGroups?.some((g) => g === "50s" || g === "60s")),
    careerAny: job.isBeginnerFriendly,
  };
}

/* ---------- 지원자 ---------- */

export type BossApplicantStatus = "submitted" | "viewed" | "contacted" | "hired" | "rejected";

/** 만 나이. 생년월일을 못 읽으면 undefined */
export function ageFrom(birthDate: string | undefined, now: Date): number | undefined {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(birthDate ?? "");
  if (!m) return undefined;
  const today = kstYmd(now);
  const [y, mo, d] = [Number(today.slice(0, 4)), Number(today.slice(5, 7)), Number(today.slice(8, 10))];
  let age = y - Number(m[1]);
  if (mo < Number(m[2]) || (mo === Number(m[2]) && d < Number(m[3]))) age -= 1;
  return age >= 0 && age < 130 ? age : undefined;
}

/** "경기 수원시 영통구" → "수원시 영통구"(시 · 도는 빼고 짧게). 한 마디뿐이면 그대로 */
export function townOf(addressArea: string | undefined): string | undefined {
  const parts = (addressArea ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return undefined;
  return parts.length > 1 ? parts.slice(1).join(" ") : parts[0];
}

/** "2019-03", "2019.03", "2019-03-01" → 달 수(연 * 12 + 월). 못 읽으면 undefined */
function monthIndex(value: string | undefined): number | undefined {
  const m = /^(\d{4})[-./]?(\d{1,2})?/.exec(value?.trim() ?? "");
  if (!m) return undefined;
  return Number(m[1]) * 12 + (m[2] ? Number(m[2]) - 1 : 0);
}

/** 경력 한 줄: "경력 3년" · "경력 8개월" · "경력 2곳"(기간을 못 읽음) · "경력 없음". 경력 칸을 뺀 이력서는 undefined */
export function careerLine(s: Pick<EmployerResumeSnapshot, "experiences" | "hasNoWorkExperience" | "experienceHidden">, now: Date): string | undefined {
  if (s.experienceHidden) return undefined;
  if (s.hasNoWorkExperience || s.experiences.length === 0) return "경력 없음";
  const nowIndex = monthIndex(kstYmd(now))!;
  let months = 0;
  for (const e of s.experiences) {
    const start = monthIndex(e.startDate);
    const end = e.isCurrent ? nowIndex : monthIndex(e.endDate);
    if (start === undefined || end === undefined || end < start) return `경력 ${s.experiences.length}곳`;
    months += end - start + 1;
  }
  if (months >= 12) return `경력 ${Math.floor(months / 12)}년`;
  return `경력 ${months}개월`;
}

export interface BossApplicantSummary {
  id: string;
  jobId: string;
  name: string;
  age?: number;
  town?: string;
  /** 경력 한 줄(경력을 뺀 이력서면 희망 직무) */
  career?: string;
  status: BossApplicantStatus;
  appliedText: string;
  /** 이력서 사본이 지워졌다(보관 기간 지남) */
  purged: boolean;
}

export interface ApplicationLike {
  id: string;
  jobId: string;
  status: string;
  createdAt: string;
  snapshot: EmployerResumeSnapshot | null;
}

function shownStatus(status: string): BossApplicantStatus {
  return (["submitted", "viewed", "contacted", "hired", "rejected"] as const).find((s) => s === status) ?? "viewed";
}

export function toApplicantSummary(app: ApplicationLike, now: Date): BossApplicantSummary {
  const s = app.snapshot;
  return {
    id: app.id,
    jobId: app.jobId,
    name: s?.name?.trim() || "지원자",
    age: ageFrom(s?.birthDate, now),
    town: townOf(s?.addressArea),
    career: s ? (careerLine(s, now) ?? s.desiredJobTitle) : undefined,
    status: shownStatus(app.status),
    appliedText: appliedLabel(app.createdAt, now),
    purged: !s,
  };
}

/** "2019-03" ~ "2022-02" → "2019.03 ~ 2022.02" (재직 중이면 "~ 지금") */
function periodText(start?: string, end?: string, current?: boolean): string {
  const f = (v?: string) => (v ? v.slice(0, 7).replace("-", ".") : "");
  const e = current ? "지금" : f(end);
  if (!start && !e) return "";
  return `${f(start)} ~ ${e}`;
}

export interface BossApplicantDetail extends BossApplicantSummary {
  intro?: string;
  /** 첫 자격(없으면 "없음") */
  license: string;
  /** 희망 직무 */
  want?: string;
  phone?: string;
  email?: string;
  addressArea?: string;
  careers: { key: string; company: string; period: string; role: string; work: string }[];
  /** 경력 칸을 뺀 이력서 */
  careerHidden: boolean;
  licenses: { key: string; name: string; org: string }[];
  skills: string[];
  educations: { key: string; text: string }[];
  trainings: { key: string; text: string }[];
  extras: { key: string; title: string; text: string }[];
  /** "2026-12-09 지원할 때의 이력서" 날짜 */
  takenDate?: string;
}

const ITEM_LABEL: Record<string, string> = { AWARD: "수상", PROJECT: "프로젝트", ACTIVITY: "활동", VOLUNTEER: "봉사", LANGUAGE: "어학" };
const join = (...xs: Array<string | undefined | null | false>) => xs.filter(Boolean).join(" · ");

export function toApplicantDetail(app: ApplicationLike, now: Date): BossApplicantDetail {
  const summary = toApplicantSummary(app, now);
  const s = app.snapshot;
  if (!s) {
    return { ...summary, license: "", careers: [], careerHidden: false, licenses: [], skills: [], educations: [], trainings: [], extras: [] };
  }
  return {
    ...summary,
    intro: s.summary?.trim() || undefined,
    license: s.qualifications[0]?.name ?? "없음",
    want: s.desiredJobTitle?.trim() || undefined,
    phone: s.phone?.trim() || undefined,
    email: s.email?.trim() || undefined,
    addressArea: s.addressArea,
    careerHidden: Boolean(s.experienceHidden),
    careers: s.experiences.map((e) => ({
      key: e.id,
      company: e.companyName,
      period: periodText(e.startDate, e.endDate, e.isCurrent),
      role: e.jobTitle || e.position || "",
      work: [e.responsibilities, e.achievements ? `성과: ${e.achievements}` : ""].filter(Boolean).join("\n"),
    })),
    licenses: s.qualifications.map((q) => ({ key: q.id, name: q.name, org: join(q.issuer, q.acquiredAt?.slice(0, 4)) })),
    skills: s.skills.map((k) => k.name).filter(Boolean),
    educations: s.educations.map((e) => ({ key: e.id, text: join(e.schoolName, e.major, e.graduationDate, e.graduationStatus) })),
    trainings: s.trainings.map((t) => ({ key: t.id, text: join(t.courseName, t.institution, periodText(t.startDate, t.endDate)) })),
    extras: (s.items ?? []).map((it) => ({
      key: it.id,
      title: `${ITEM_LABEL[it.sectionType] ?? "기타"} · ${it.title}`,
      text: join(it.organization, periodText(it.periodStart, it.periodEnd), it.description),
    })),
    takenDate: s.takenAt ? kstYmd(new Date(s.takenAt)) : undefined,
  };
}

/* ---------- 알림 ---------- */

export interface BossAlert {
  id: string;
  kind: "apply" | "due";
  title: string;
  sub: string;
  when: string;
  href: string;
}

/**
 * 사장님 알림 목록(확정안 BossAlerts). 저장 표 없이 그때그때 만든다(대조표 2장).
 * - 새 지원(submitted): 알림 설정 "새 지원자 알림"이 켜져 있을 때
 * - 마감 3일 안(오늘 포함) 게시 중 공고: "마감 알림"이 켜져 있을 때
 */
export function buildBossAlerts(input: {
  applicants: BossApplicantSummary[];
  jobs: Pick<BossJobCard, "id" | "title" | "state">[];
  deadlines: Record<string, string | undefined>;
  notify: { newApplicant: boolean; deadline: boolean };
  now: Date;
}): BossAlert[] {
  const { applicants, jobs, deadlines, notify, now } = input;
  const titleOf = new Map(jobs.map((j) => [j.id, j.title]));
  const apply = notify.newApplicant
    ? applicants
        .filter((a) => a.status === "submitted")
        .map((a) => ({
          id: a.id,
          kind: "apply" as const,
          title: a.age !== undefined ? `${a.name}님(${a.age}세)이 지원했어요` : `${a.name}님이 지원했어요`,
          sub: titleOf.get(a.jobId) ?? "",
          when: a.appliedText,
          href: `/employer/applicants?job=${a.jobId}`,
        }))
    : [];
  const due = notify.deadline
    ? jobs
        .filter((j) => j.state === "open" && deadlines[j.id])
        .map((j) => ({ j, left: daysUntil(deadlines[j.id]!, now) }))
        .filter(({ left }) => left >= 0 && left <= 3)
        .sort((a, b) => a.left - b.left)
        .map(({ j, left }) => ({
          id: `due-${j.id}`,
          kind: "due" as const,
          title: left ? `공고 마감이 ${left}일 남았어요` : "오늘 공고가 마감돼요",
          sub: j.title,
          when: "마감 전 알림",
          href: "/employer/jobs",
        }))
    : [];
  return [...apply, ...due];
}

/* ---------- 업체 정보 ---------- */

/** 대표 번호: 숫자 · 하이픈 · 공백만, 8~13자리 숫자. 비우면 null(지움) */
export function normalizeShopPhone(raw: string): string | null | undefined {
  const t = raw.trim();
  if (!t) return null;
  if (!/^[\d\s-]+$/.test(t)) return undefined;
  const digits = t.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 13) return undefined;
  return t.replace(/\s+/g, "");
}
