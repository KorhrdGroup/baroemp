import "server-only";
import type { CurrentUser } from "@/lib/auth/session";
import { formatBusinessNumber } from "@/lib/employer/business-number";
import {
  bossCategoryOf,
  buildBossAlerts,
  isLiveState,
  toApplicantSummary,
  toBossJobCard,
  type BossAlert,
  type BossJobCard,
} from "@/lib/employer/app-view";
import { EMPLOYER_RULES_VERSION, PENDING_REVIEW } from "@/lib/employer/constants";
import type { EmployerJobForm } from "@/lib/employer/job-post";
import { hasAgreedEmployerRules } from "@/lib/employer/rules";
import { kstDate } from "@/lib/utils/kst-time";
import { shortLocation } from "@/features/jobs/job-card";
import { getProfileRepository } from "@/lib/repositories";
import { getBusinessByUser, isPhoneVerified, type EmployerBusiness } from "@/services/employer/employer-business.service";
import { jobToForm, listEmployerJobs, type EmployerJobListItem } from "@/services/employer/employer-job.service";
import {
  DEFAULT_EMPLOYER_APP_SETTINGS,
  countHiredForOwner,
  getEmployerAppSettings,
  listApplicantsForOwner,
  listNewApplicantsForOwner,
} from "@/services/employer/employer-app.service";
import type { Job } from "@/types";
import type { BossApplicantGroup } from "./app-boss-applicants";
import type { BossBizView } from "./app-boss-biz";
import type { BossDoneView } from "./app-boss-done";
import type { BossHomeView } from "./app-boss-home";
import type { BossJobFormView } from "./app-boss-job-form";
import type { BossMoreView } from "./app-boss-more";

/*
  앱 사장님 화면 데이터(2026-12-10). 서비스(services/employer/*)에서 읽어 app-view.ts 의 순수 함수로 화면 값(View)을 만든다.
  page.tsx 는 이 함수를 부르고 화면 컴포넌트(app-boss-*.tsx)에 값과 액션만 넘긴다 — 디자인을 바꿔도 이 파일은 그대로.
*/

function cards(items: EmployerJobListItem[], now: Date): BossJobCard[] {
  return items.map((i) => toBossJobCard(i, now, shortLocation(i.job)));
}

/** 알림 설정. 사업자가 없거나 읽지 못하면 모두 켬(기본값) */
function notifyOf(settings: { notifyNewApplicant: boolean; notifyDeadline: boolean } | null) {
  return settings ? { newApplicant: settings.notifyNewApplicant, deadline: settings.notifyDeadline } : { newApplicant: true, deadline: true };
}

export async function loadBossHome(userId: string, now = new Date()): Promise<BossHomeView> {
  const business = await getBusinessByUser(userId);
  if (!business) {
    return { business: null, blocked: false, freshCount: 0, hasAlerts: false, newest: [], hasJobs: false, hasApplicants: false, openCount: 0 };
  }
  const blocked = Boolean(business.blockedAt);
  const [items, fresh, settings] = await Promise.all([
    listEmployerJobs(userId),
    blocked ? Promise.resolve([]) : listNewApplicantsForOwner(userId, 3),
    getEmployerAppSettings(userId).catch(() => null),
  ]);
  const list = cards(items, now);
  // 종 빨간 점은 알림 목록(loadBossAlerts)과 같은 규칙: 알림 설정에서 끈 종류는 빼고, 목록에 하나라도 있을 때만
  const notify = notifyOf(settings);
  const hasAlerts =
    buildBossAlerts({
      applicants: fresh.map((a) => toApplicantSummary(a, now)),
      jobs: list,
      deadlines: Object.fromEntries(items.map((i) => [i.job.id, i.job.applyDeadline])),
      notify,
      now,
    }).length > 0;
  const titleOf = new Map(items.map((i) => [i.job.id, i.job.title]));
  return {
    business: { name: business.businessName, numberText: formatBusinessNumber(business.businessNumber) },
    blocked,
    freshCount: blocked ? 0 : items.reduce((n, i) => n + i.newCount, 0),
    hasAlerts,
    newest: fresh.map((a) => {
      const s = toApplicantSummary(a, now);
      return { id: s.id, jobId: s.jobId, name: s.name, age: s.age, town: s.town, jobTitle: titleOf.get(s.jobId) ?? "" };
    }),
    hasJobs: items.length > 0,
    hasApplicants: !blocked && items.some((i) => i.applicantCount > 0),
    openCount: list.filter((j) => isLiveState(j.state)).length,
  };
}

export async function loadBossJobs(userId: string, now = new Date()): Promise<BossJobCard[]> {
  return cards(await listEmployerJobs(userId), now);
}

export async function loadBossApplicants(userId: string, jobId?: string, now = new Date()): Promise<{ blocked: boolean; groups: BossApplicantGroup[] }> {
  const [items, apps] = await Promise.all([listEmployerJobs(userId), listApplicantsForOwner(userId, { jobId })]);
  if (apps === null) return { blocked: true, groups: [] };
  // 공고 차례(새것부터)대로 묶는다. 지원은 새것부터
  const groups = items
    .map((i) => ({
      job: { id: i.job.id, title: i.job.title },
      applicants: apps.filter((a) => a.jobId === i.job.id).map((a) => toApplicantSummary(a, now)),
    }))
    .filter((g) => g.applicants.length > 0);
  return { blocked: false, groups };
}

export async function loadBossAlerts(userId: string, now = new Date()): Promise<{ alerts: BossAlert[]; anyOn: boolean }> {
  const [settings, items, fresh] = await Promise.all([
    getEmployerAppSettings(userId),
    listEmployerJobs(userId),
    listNewApplicantsForOwner(userId, 50),
  ]);
  const notify = notifyOf(settings);
  const list = cards(items, now);
  const deadlines = Object.fromEntries(items.map((i) => [i.job.id, i.job.applyDeadline]));
  return {
    alerts: buildBossAlerts({ applicants: fresh.map((a) => toApplicantSummary(a, now)), jobs: list, deadlines, notify, now }),
    anyOn: notify.newApplicant || notify.deadline,
  };
}

export async function loadBossMore(user: CurrentUser): Promise<BossMoreView> {
  const [business, settings, items, phoneVerified, hired, profile] = await Promise.all([
    getBusinessByUser(user.id),
    getEmployerAppSettings(user.id),
    listEmployerJobs(user.id),
    isPhoneVerified(user.id),
    countHiredForOwner(user.id),
    getProfileRepository()
      .findById(user.id)
      .catch(() => null),
  ]);
  const s = settings ?? DEFAULT_EMPLOYER_APP_SETTINGS;
  const name = profile?.name?.trim() || user.name?.trim() || "회원";
  const now = new Date();
  return {
    title: business?.businessName ?? `${name} 사장님`,
    subtitle: business ? `대표 ${business.representativeName}` : "사업자 확인 전이에요",
    stats: {
      hired,
      open: cards(items, now).filter((j) => isLiveState(j.state)).length,
      applicants: items.reduce((n, i) => n + i.applicantCount, 0),
    },
    phoneVerified,
    phoneHref: phoneVerified ? "/mypage/account" : "/employer/register",
    hasBusiness: Boolean(business),
    shop: { address: s.shopAddress, sido: s.shopSido, sigungu: s.shopSigungu, phone: s.shopPhone, contactName: s.defaultContactName },
    notify: { newApplicant: s.notifyNewApplicant, deadline: s.notifyDeadline },
  };
}

export function bossBizView(business: EmployerBusiness | null, phoneVerified: boolean, next?: string): BossBizView {
  if (business) {
    return {
      step: "done",
      next,
      business: {
        name: business.businessName,
        numberText: formatBusinessNumber(business.businessNumber),
        representative: business.representativeName,
        verifiedText: kstDate(business.verifiedAt).replace(/^(\d{4})-(\d{2})-(\d{2})$/, (_, y, m, d) => `${y}년 ${Number(m)}월 ${Number(d)}일`),
        blocked: Boolean(business.blockedAt),
      },
    };
  }
  return { step: phoneVerified ? "form" : "verify", next };
}

/** 새 공고 첫 값(확정안: 시간제 · 시급 · 중장년 환영 켬). 업체 정보 주소 · 담당자를 미리 채운다 */
export async function loadBossNewJobForm(userId: string, business: EmployerBusiness, categoryKey: string): Promise<BossJobFormView> {
  const settings = await getEmployerAppSettings(userId).catch(() => null);
  const s = settings ?? DEFAULT_EMPLOYER_APP_SETTINGS;
  const initial: EmployerJobForm = {
    title: "",
    categoryKey,
    address: s.shopAddress && s.shopSido ? s.shopAddress : "",
    addressDetail: "",
    sido: s.shopAddress && s.shopSido ? s.shopSido : "",
    sigungu: s.shopAddress && s.shopSido ? s.shopSigungu : "",
    workType: "part_time",
    salaryType: "hourly",
    salaryAmount: 0,
    workDays: "",
    workHours: "",
    description: "",
    preferred: "",
    midlifeWelcome: true,
    careerAny: false,
    deadline: "",
    contactName: s.defaultContactName || business.defaultContactName || "",
  };
  return {
    businessName: business.businessName,
    initial,
    needsRules: !hasAgreedEmployerRules(business, EMPLOYER_RULES_VERSION),
  };
}

export function bossEditJobForm(job: Job, business: EmployerBusiness | null): BossJobFormView {
  return {
    jobId: job.id,
    businessName: business?.businessName ?? job.companyName,
    initial: jobToForm(job),
    needsRules: Boolean(business && !hasAgreedEmployerRules(business, EMPLOYER_RULES_VERSION)),
    pendingReview: job.hiddenReason === PENDING_REVIEW,
  };
}

export function bossDoneView(job: Job, edited: boolean, now = new Date()): BossDoneView {
  const card = toBossJobCard({ job, applicantCount: 0, newCount: 0 }, now, shortLocation(job));
  return {
    edited,
    pending: job.hiddenReason === PENDING_REVIEW,
    job: {
      id: job.id,
      categoryKey: bossCategoryOf(job.jobCategory),
      categoryLabel: card.categoryLabel,
      title: job.title,
      payText: card.payText,
      tags: [card.placeText, card.workTypeLabel, job.workDays ?? "", card.midlifeWelcome ? "중장년 우대" : "", card.careerAny ? "경력 무관" : ""].filter(Boolean),
      deadlineText: card.deadlineText,
    },
  };
}
