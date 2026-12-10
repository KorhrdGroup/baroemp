// src/services/employer/employer-business.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isValidBusinessNumber, normalizeBusinessNumber } from "@/lib/employer/business-number";
import { EMPLOYER_RULES_VERSION } from "@/lib/employer/constants";
import { fetchNtsStatus, NtsUnavailableError } from "./nts.service";

export interface EmployerBusiness {
  id: string;
  /** 탈퇴한 차단 사업자는 비어 있다(번호 재등록을 막으려고 행만 남김). */
  userId: string | null;
  businessNumber: string;
  businessName: string;
  representativeName: string;
  verifiedAt: string;
  blockedAt: string | null;
  /** 사장님 이용 규칙 동의 시각 · 판(0120). 동의 전이면 null. */
  rulesAgreedAt: string | null;
  rulesVersion: string | null;
  /** 업체 정보의 공고 담당자(0120). 공고 담당자 칸을 비우면 이 이름 → 대표자 이름 순으로 채운다. */
  defaultContactName: string | null;
}

export type RegisterFailure =
  | "phone_unverified" | "rules_not_agreed" | "invalid_number" | "unregistered" | "suspended" | "closed" | "taken" | "unavailable" | "already";

function admin() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

function mapBusiness(r: Record<string, unknown>): EmployerBusiness {
  return {
    id: String(r.id),
    userId: (r.user_id as string | null) ?? null,
    businessNumber: String(r.business_number),
    businessName: String(r.business_name),
    representativeName: String(r.representative_name),
    verifiedAt: String(r.verified_at),
    blockedAt: (r.blocked_at as string | null) ?? null,
    rulesAgreedAt: (r.rules_agreed_at as string | null) ?? null,
    rulesVersion: (r.rules_version as string | null) ?? null,
    defaultContactName: (r.default_contact_name as string | null)?.trim() || null,
  };
}

export async function getBusinessByUser(userId: string): Promise<EmployerBusiness | null> {
  const { data, error } = await admin().from("employer_businesses").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data ? mapBusiness(data as Record<string, unknown>) : null;
}

export async function getBusinessById(id: string): Promise<EmployerBusiness | null> {
  const { data, error } = await admin().from("employer_businesses").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? mapBusiness(data as Record<string, unknown>) : null;
}

/** 앱 홈 · 포인트와 같은 기준: point_phones 에 행이 있으면 휴대폰 인증을 마친 회원 */
export async function isPhoneVerified(userId: string): Promise<boolean> {
  const { data, error } = await admin().from("point_phones").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function registerBusiness(
  userId: string,
  input: { businessNumber: string; businessName: string; representativeName: string; rulesAgreed: boolean },
): Promise<{ ok: true; business: EmployerBusiness } | { ok: false; reason: RegisterFailure }> {
  if (!(await isPhoneVerified(userId))) return { ok: false, reason: "phone_unverified" };
  // 사장님 이용 규칙(금지 공고 · 무관용)에 동의해야 등록한다(애플 1.2, 설계 4-4). 화면 체크만 믿지 않고 서버에서 다시 본다.
  if (input.rulesAgreed !== true) return { ok: false, reason: "rules_not_agreed" };
  if (await getBusinessByUser(userId)) return { ok: false, reason: "already" };
  const bno = normalizeBusinessNumber(input.businessNumber);
  const name = input.businessName.trim();
  const rep = input.representativeName.trim();
  if (!bno || !isValidBusinessNumber(bno) || !name || !rep) return { ok: false, reason: "invalid_number" };

  const { data: taken, error: takenError } = await admin()
    .from("employer_businesses")
    .select("id")
    .eq("business_number", bno)
    .maybeSingle();
  if (takenError) throw takenError;
  if (taken) return { ok: false, reason: "taken" };

  let nts;
  try {
    nts = await fetchNtsStatus(bno);
  } catch (e) {
    if (e instanceof NtsUnavailableError) {
      console.error("[employer] nts unavailable", e.message);
      return { ok: false, reason: "unavailable" };
    }
    throw e;
  }
  if (nts.status !== "active") return { ok: false, reason: nts.status };

  const { data, error } = await admin()
    .from("employer_businesses")
    .insert({
      user_id: userId,
      business_number: bno,
      business_name: name,
      representative_name: rep,
      nts_status_code: nts.code,
      nts_tax_type: nts.taxType,
      verified_at: new Date().toISOString(),
      rules_agreed_at: new Date().toISOString(),
      rules_version: EMPLOYER_RULES_VERSION,
    })
    .select("*")
    .single();
  // 동시에 같은 번호로 등록한 경우(unique 위반)
  if (error?.code === "23505") {
    // unique 위반은 두 가지: 같은 회원이 동시에 두 번 눌렀거나(user_id), 다른 회원이 같은 번호를 먼저 등록했거나(business_number).
    const mine = await getBusinessByUser(userId);
    if (mine && mine.businessNumber === bno) return { ok: true, business: mine };
    if (mine) return { ok: false, reason: "already" };
    return { ok: false, reason: "taken" };
  }
  if (error) throw error;
  return { ok: true, business: mapBusiness(data as Record<string, unknown>) };
}

/**
 * 이미 등록한 사장님이 이용 규칙에 동의(설계 4-4: 기존 사업자는 다음 공고 저장 때 동의받는다).
 * 차단된 사업자도 동의 기록은 남길 수 있다(차단은 공고 저장에서 따로 막는다).
 */
export async function agreeEmployerRules(userId: string): Promise<boolean> {
  const { data, error } = await admin()
    .from("employer_businesses")
    .update({ rules_agreed_at: new Date().toISOString(), rules_version: EMPLOYER_RULES_VERSION })
    .eq("user_id", userId)
    .select("id");
  if (error) throw error;
  return (data ?? []).length > 0;
}
