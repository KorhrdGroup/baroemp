"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { sanitizeNextPath } from "@/lib/auth/redirect";
import { agreeEmployerRules, registerBusiness, type RegisterFailure } from "@/services/employer/employer-business.service";
import {
  closeEmployerJob,
  createEmployerJob,
  reopenEmployerJob,
  updateEmployerJob,
} from "@/services/employer/employer-job.service";
import type { EmployerJobForm, EmployerJobFormErrors } from "@/lib/employer/job-post";

export interface RegisterValues { businessNumber: string; businessName: string; representativeName: string; rulesAgreed: boolean }
export interface RegisterState { error?: string; values?: RegisterValues; nonce?: number }
export interface JobFormState {
  errors?: EmployerJobFormErrors;
  error?: string;
  values?: EmployerJobForm;
  /** 급여 칸에 적은 글자 그대로(숫자가 아니어도 실패 뒤 칸에 다시 보여 준다). */
  salaryRaw?: string;
  /** 이용 규칙 동의가 필요해 저장하지 못했다 → 화면에 동의 체크를 띄운다. */
  needsRules?: boolean;
  nonce?: number;
}

const SESSION_LOST = "로그인이 끊겼어요. 다시 로그인해 주세요.";
const TEMP_ERROR = "잠시 문제가 생겼어요. 다시 시도해 주세요.";

const REGISTER_MESSAGES: Record<RegisterFailure, string> = {
  phone_unverified: "휴대폰 인증을 먼저 마쳐 주세요.",
  rules_not_agreed: "사장님 이용 규칙에 동의해 주세요.",
  invalid_number: "사업자등록번호 · 상호 · 대표자명을 다시 확인해 주세요.",
  unregistered: "국세청에서 찾을 수 없는 번호예요. 개업한 지 1~2일 안이라면 그 뒤에 다시 시도해 주세요.",
  suspended: "휴업 중인 사업자는 공고를 올릴 수 없어요.",
  closed: "폐업한 사업자는 공고를 올릴 수 없어요.",
  taken: "이미 다른 회원이 등록한 사업자예요. 고객센터(02-2135-6513)로 문의해 주세요.",
  unavailable: "국세청 확인이 잠시 안 돼요. 잠시 뒤 다시 시도해 주세요.",
  already: "이미 사업자를 등록했어요.",
};

const JOB_REASON_MESSAGES = {
  no_business: "사업자 등록을 먼저 해 주세요.",
  blocked: "이용이 제한되었어요. 고객센터로 문의해 주세요.",
  not_owner: "내 공고만 고칠 수 있어요.",
  hidden: "관리자가 확인 중인 공고라 지금은 고치거나 다시 올릴 수 없어요. 고객센터(02-2135-6513)로 문의해 주세요.",
  closed: "마감된 공고예요. 사장님 보드에서 '다시 올리기'로 마감일을 고른 뒤 고쳐 주세요.",
  rules_required: "사장님 이용 규칙에 동의해야 공고를 올리거나 고칠 수 있어요.",
} as const;

export async function registerBusinessAction(_prev: RegisterState, formData: FormData): Promise<RegisterState> {
  const values: RegisterValues = {
    businessNumber: String(formData.get("businessNumber") ?? ""),
    businessName: String(formData.get("businessName") ?? ""),
    representativeName: String(formData.get("representativeName") ?? ""),
    rulesAgreed: formData.get("rulesAgreed") === "on",
  };
  const user = await getCurrentUser();
  if (!user) return { error: SESSION_LOST, values, nonce: Date.now() };
  let r: Awaited<ReturnType<typeof registerBusiness>>;
  try {
    r = await registerBusiness(user.id, values);
  } catch (e) {
    console.error("[employer] 사업자 등록 실패", e);
    return { error: TEMP_ERROR, values, nonce: Date.now() };
  }
  // 앱 사업자 확인(확정안 BizCheck): 확인한 뒤 같은 화면의 완료 카드로. 공고 올리기에서 왔으면(next) 거기서 이어 간다
  const app = await isAppRequest();
  if (!r.ok) {
    if (r.reason === "already") redirect(app ? appRegisterDone(formData) : "/employer");
    return { error: REGISTER_MESSAGES[r.reason], values, nonce: Date.now() };
  }
  revalidatePath("/employer", "layout");
  redirect(app ? appRegisterDone(formData) : "/employer/jobs/new?welcome=1");
}

/** 사장님 화면 안으로만 돌아간다(next 는 /employer/... 만 받는다) */
function employerNext(raw: FormDataEntryValue | null): string | null {
  const next = sanitizeNextPath(typeof raw === "string" ? raw : "", "");
  return next.startsWith("/employer/") ? next : null;
}

function appRegisterDone(formData: FormData): string {
  const next = employerNext(formData.get("next"));
  return `/employer/register${next ? `?next=${encodeURIComponent(next)}` : ""}`;
}

/** 숫자(쉼표 · 공백 허용)만 받는다. "200만", "9,860.5" 같은 값은 NaN 으로 둬 검증에서 걸리게 한다. */
function parseSalary(raw: string): number {
  const t = raw.trim();
  if (!t) return 0;
  if (!/^[\d,\s]+$/.test(t)) return NaN;
  return Number(t.replace(/[,\s]/g, ""));
}

function formFromData(fd: FormData): EmployerJobForm {
  const s = (k: string) => String(fd.get(k) ?? "");
  return {
    title: s("title"),
    categoryKey: s("categoryKey"),
    address: s("address"),
    addressDetail: s("addressDetail"),
    sido: s("sido"),
    sigungu: s("sigungu"),
    workType: s("workType") as EmployerJobForm["workType"],
    salaryType: s("salaryType") as EmployerJobForm["salaryType"],
    salaryAmount: parseSalary(s("salaryAmount")),
    workDays: s("workDays"),
    workHours: s("workHours"),
    description: s("description"),
    preferred: s("preferred"),
    midlifeWelcome: fd.get("midlifeWelcome") === "on",
    careerAny: fd.get("careerAny") === "on",
    deadline: s("deadline"),
    contactName: s("contactName"),
  };
}

export async function saveEmployerJobAction(_prev: JobFormState, formData: FormData): Promise<JobFormState> {
  const jobId = String(formData.get("jobId") ?? "");
  const form = formFromData(formData);
  const salaryRaw = String(formData.get("salaryAmount") ?? "");
  const user = await getCurrentUser();
  if (!user) return { error: SESSION_LOST, values: form, salaryRaw, nonce: Date.now() };
  let r: Awaited<ReturnType<typeof createEmployerJob>>;
  try {
    // 기존 사장님(규칙 동의 전)은 폼의 [필수] 동의 체크를 켜고 저장하면 동의를 먼저 남긴다.
    if (formData.get("rulesAgreed") === "on") await agreeEmployerRules(user.id);
    r = jobId ? await updateEmployerJob(user.id, jobId, form) : await createEmployerJob(user.id, form);
  } catch (e) {
    console.error("[employer] 공고 저장 실패", e);
    return { error: TEMP_ERROR, values: form, salaryRaw, nonce: Date.now() };
  }
  if (!r.ok) {
    return r.errors
      ? { errors: r.errors, values: form, salaryRaw, nonce: Date.now() }
      : {
          error: JOB_REASON_MESSAGES[r.reason ?? "not_owner"],
          needsRules: r.reason === "rules_required",
          values: form,
          salaryRaw,
          nonce: Date.now(),
        };
  }
  revalidatePath("/employer", "layout");
  // 앱(확정안 Posted): 완료 화면으로. 확인 대기면 완료 화면이 "확인 중이에요"를 알린다(공고 상태로 판단)
  if (await isAppRequest()) redirect(`/employer/jobs/${r.jobId}/done${jobId ? "?edit=1" : ""}`);
  // 확인 대기로 저장됐으면 보드에서 "확인 중이에요"를 알린다.
  redirect(`/employer?saved=${r.jobId}${r.pending ? "&pending=1" : ""}`);
}

export async function closeEmployerJobAction(jobId: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SESSION_LOST };
  let closed: boolean;
  try {
    closed = await closeEmployerJob(user.id, jobId);
  } catch (e) {
    console.error("[employer] 공고 마감 실패", e);
    return { error: TEMP_ERROR };
  }
  revalidatePath("/employer");
  return closed ? {} : { error: JOB_REASON_MESSAGES.not_owner };
}

export async function reopenEmployerJobAction(jobId: string, deadline: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SESSION_LOST };
  let r: Awaited<ReturnType<typeof reopenEmployerJob>>;
  try {
    r = await reopenEmployerJob(user.id, jobId, deadline);
  } catch (e) {
    console.error("[employer] 공고 다시 올리기 실패", e);
    return { error: TEMP_ERROR };
  }
  revalidatePath("/employer");
  if (r.ok) return {};
  if (r.errors) {
    if (r.errors.deadline) return { error: r.errors.deadline };
    // 마감한 글은 고칠 수 없으므로, 내용이 걸리면 새 공고로 올리도록 안내한다.
    const first = Object.values(r.errors)[0];
    return { error: first ? `${first} 내용을 고쳐 새 공고로 올려 주세요.` : JOB_REASON_MESSAGES.not_owner };
  }
  return { error: JOB_REASON_MESSAGES[r.reason ?? "not_owner"] };
}

/** 사장님 보드의 "이용 규칙 동의" 카드(기존 사장님용). */
export async function agreeEmployerRulesAction(): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: SESSION_LOST };
  try {
    if (!(await agreeEmployerRules(user.id))) return { error: JOB_REASON_MESSAGES.no_business };
  } catch (e) {
    console.error("[employer] 이용 규칙 동의 저장 실패", e);
    return { error: TEMP_ERROR };
  }
  revalidatePath("/employer");
  return {};
}
