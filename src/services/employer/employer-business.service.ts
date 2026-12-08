// src/services/employer/employer-business.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isValidBusinessNumber, normalizeBusinessNumber } from "@/lib/employer/business-number";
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
}

export type RegisterFailure =
  | "phone_unverified" | "invalid_number" | "unregistered" | "suspended" | "closed" | "taken" | "unavailable" | "already";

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
  input: { businessNumber: string; businessName: string; representativeName: string },
): Promise<{ ok: true; business: EmployerBusiness } | { ok: false; reason: RegisterFailure }> {
  if (!(await isPhoneVerified(userId))) return { ok: false, reason: "phone_unverified" };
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
