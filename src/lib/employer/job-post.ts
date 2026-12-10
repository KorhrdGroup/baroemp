import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { DEADLINE_MAX_DAYS, EMPLOYER_SOURCE, minHourlyWageFor, warnIfNextYearWageMissing } from "./constants";
import { regionFromSido } from "./region-from-sido";

export const EMPLOYER_SALARY_TYPES = [
  { key: "hourly", label: "시급" },
  { key: "daily", label: "일급" },
  { key: "monthly", label: "월급" },
] as const;
export type EmployerSalaryType = (typeof EMPLOYER_SALARY_TYPES)[number]["key"];

export const EMPLOYER_WORK_TYPES = [
  { key: "full_time", label: "정규직" },
  { key: "part_time", label: "시간제" },
  { key: "contract", label: "계약직" },
  { key: "daily", label: "일용직" },
] as const;
export type EmployerWorkType = (typeof EMPLOYER_WORK_TYPES)[number]["key"];

/** 이보다 적으면 단위를 잘못 고른 것일 수 있어 폼에서 확인만 묻는다(정책 4: 일급 · 월급은 막지 않고 안내만). */
export const LOW_SALARY_NOTICE_UNDER: Partial<Record<EmployerSalaryType, number>> = { daily: 30_000, monthly: 500_000 };

/** 월급 50만 원 · 일급 3만 원 미만이면 "월급이 맞나요?" 안내 문구. 저장은 막지 않는다. 해당 없으면 null. */
export function lowSalaryNotice(salaryType: string, amount: number): string | null {
  if (salaryType !== "daily" && salaryType !== "monthly") return null;
  const under = LOW_SALARY_NOTICE_UNDER[salaryType];
  if (!under || !Number.isFinite(amount) || amount <= 0 || amount >= under) return null;
  const unit = salaryType === "monthly" ? "월급" : "일급";
  return `${unit}이 ${amount.toLocaleString("ko-KR")}원이 맞나요? 시급이라면 급여 방식을 시급으로 바꿔 주세요. 맞다면 그대로 저장해도 돼요.`;
}

export const ADDRESS_DETAIL_MAX = 100;

/** 근무지 한 줄: 도로명 주소 + 상세 주소(있으면). 공고 상세 화면과 location_detail 이 같은 꼴을 쓴다. */
export function jobPlaceText(address: string | null | undefined, detail: string | null | undefined): string {
  return [address?.trim(), detail?.trim()].filter(Boolean).join(" ");
}

export interface EmployerJobForm {
  title: string;
  categoryKey: string;
  address: string;
  /** 상세 주소(선택, 100자). 동 · 호수 · 층처럼 주소 검색 뒤에 덧붙이는 칸 */
  addressDetail: string;
  sido: string;
  sigungu: string;
  workType: EmployerWorkType;
  salaryType: EmployerSalaryType;
  salaryAmount: number;
  workDays: string;
  workHours: string;
  description: string;
  preferred: string;
  midlifeWelcome: boolean;
  careerAny: boolean;
  /** YYYY-MM-DD (한국 날짜) */
  deadline: string;
  contactName: string;
}

export type EmployerJobFormErrors = Partial<Record<keyof EmployerJobForm, string>>;

const DAY_MS = 86_400_000;
const KST_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });

/** YYYY-MM-DD 이면서 달력에 있는 날짜인지(2026-12-32 · 2026-02-30 은 거절) */
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function jobCategoryFromKey(key: string): string {
  return JOB_CATEGORY_GROUPS.find((g) => g.key === key)?.prefixes[0] ?? "other";
}

export function validateEmployerJobForm(
  form: EmployerJobForm,
  now: Date,
): { ok: true; value: EmployerJobForm } | { ok: false; errors: EmployerJobFormErrors } {
  const errors: EmployerJobFormErrors = {};
  const title = form.title.trim();
  if (!title) errors.title = "제목을 적어 주세요.";
  else if (title.length > 60) errors.title = "제목은 60자까지 쓸 수 있어요.";
  if (!form.address.trim()) errors.address = "근무지 주소를 검색해 골라 주세요.";
  else if (form.address.trim().length > 200) errors.address = "주소가 너무 길어요.";
  else if (!regionFromSido(form.sido)) errors.address = "주소를 다시 검색해 골라 주세요.";
  if ((form.addressDetail ?? "").trim().length > ADDRESS_DETAIL_MAX) errors.addressDetail = `상세 주소는 ${ADDRESS_DETAIL_MAX}자까지 쓸 수 있어요.`;
  if (form.sido.trim().length > 30) errors.sido = "시 · 도 이름이 너무 길어요.";
  if (form.sigungu.trim().length > 30) errors.sigungu = "시 · 군 · 구 이름이 너무 길어요.";
  else if (form.sigungu.trim() && !form.sido.trim()) errors.sigungu = "주소를 다시 검색해 골라 주세요.";
  if (!EMPLOYER_WORK_TYPES.some((t) => t.key === form.workType)) errors.workType = "근무 형태를 골라 주세요.";
  if (!EMPLOYER_SALARY_TYPES.some((t) => t.key === form.salaryType)) errors.salaryType = "급여 방식을 골라 주세요.";
  if (Number.isNaN(form.salaryAmount)) errors.salaryAmount = "급여는 숫자만 적어 주세요. (예: 12000)";
  else if (!Number.isFinite(form.salaryAmount) || form.salaryAmount <= 0) errors.salaryAmount = "급여 금액을 적어 주세요.";
  else if (form.salaryAmount > 100_000_000) errors.salaryAmount = "금액을 다시 확인해 주세요.";
  else if (form.salaryType === "hourly") {
    // 정책 4: 시급은 그해 최저시급보다 적으면 저장을 막는다(일급 · 월급은 화면에서 안내만).
    const today = KST_DATE.format(now);
    const year = Number(today.slice(0, 4));
    warnIfNextYearWageMissing([year, Number(today.slice(5, 7))]);
    const min = minHourlyWageFor(year);
    if (form.salaryAmount < min) {
      errors.salaryAmount = `시급은 ${year}년 최저시급(${min.toLocaleString("ko-KR")}원)보다 적게 쓸 수 없어요.`;
    }
  }
  if (!form.workDays.trim()) errors.workDays = "근무 요일을 적어 주세요.";
  else if (form.workDays.trim().length > 50) errors.workDays = "근무 요일이 너무 길어요.";
  if (!form.workHours.trim()) errors.workHours = "근무 시간을 적어 주세요.";
  else if (form.workHours.trim().length > 50) errors.workHours = "근무 시간이 너무 길어요.";
  const description = form.description.trim();
  if (!description) errors.description = "하는 일을 적어 주세요.";
  else if (description.length > 3000) errors.description = "3000자까지 쓸 수 있어요.";
  if (form.preferred.length > 1000) errors.preferred = "1000자까지 쓸 수 있어요.";
  if (!form.contactName.trim()) errors.contactName = "담당자 이름을 적어 주세요.";
  else if (form.contactName.trim().length > 30) errors.contactName = "담당자 이름이 너무 길어요.";

  const today = KST_DATE.format(now);
  const max = KST_DATE.format(new Date(now.getTime() + DEADLINE_MAX_DAYS * DAY_MS));
  if (!isCalendarDate(form.deadline)) errors.deadline = "마감일을 골라 주세요.";
  else if (form.deadline < today) errors.deadline = "마감일은 오늘이나 그 뒤로 골라 주세요.";
  else if (form.deadline > max) errors.deadline = `마감일은 ${DEADLINE_MAX_DAYS}일 안으로 골라 주세요.`;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      ...form,
      title,
      description,
      contactName: form.contactName.trim(),
      preferred: form.preferred.trim(),
      address: form.address.trim(),
      addressDetail: (form.addressDetail ?? "").trim(),
      sido: form.sido.trim(),
      sigungu: form.sigungu.trim(),
      workDays: form.workDays.trim(),
      workHours: form.workHours.trim(),
    },
  };
}

/** 검증을 마친 폼 → jobs 행(snake_case). 마감일은 수집 공고와 같이 UTC 자정으로 넣는다(마감일 당일까지 보임). */
export function toJobRow(
  form: EmployerJobForm,
  owner: { userId: string; businessId: string; businessName: string; businessNumber: string },
  now: Date,
): Record<string, unknown> {
  const region = regionFromSido(form.sido);
  return {
    title: form.title,
    company_name: owner.businessName,
    business_registration_number: owner.businessNumber,
    job_category: jobCategoryFromKey(form.categoryKey),
    region,
    region_sigungu: form.sigungu || null,
    address: form.address,
    address_detail: form.addressDetail || null,
    location_detail: jobPlaceText(form.address, form.addressDetail),
    work_type: form.workType,
    salary_type: form.salaryType,
    salary_min: form.salaryAmount,
    salary_max: form.salaryAmount,
    salary_text: `${form.salaryAmount}원`,
    work_days: form.workDays,
    work_hours: form.workHours,
    description: form.description,
    requirements: form.preferred || null,
    is_beginner_friendly: form.careerAny,
    career_requirement: form.careerAny ? "any" : "experienced",
    recommended_age_groups: form.midlifeWelcome ? ["50s", "60s"] : [],
    preferred_qualifications: [],
    tags: [],
    posted_at: now.toISOString(),
    apply_deadline: `${form.deadline}T00:00:00.000Z`,
    status: "published",
    is_active: true,
    closed_at: null,
    source: "direct",
    external_source: EMPLOYER_SOURCE,
    external_id: null,
    owner_user_id: owner.userId,
    employer_business_id: owner.businessId,
    contact_name: form.contactName,
  };
}
