import type { PhoneVerification, PhoneVerificationCreateInput } from "@/types";
import type { PhoneVerificationRepository } from "../phone-verification-repository";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { throwDataSourceError } from "@/lib/data/errors";
import { unwrapMaybe } from "./query-helpers";

function mapRow(row: Record<string, unknown>): PhoneVerification {
  return {
    id: String(row.id),
    phone: String(row.phone),
    purpose: row.purpose as PhoneVerification["purpose"],
    codeHash: String(row.code_hash),
    expiresAt: String(row.expires_at),
    attemptCount: Number(row.attempt_count ?? 0),
    verifiedAt: (row.verified_at as string | null) ?? undefined,
    consumedAt: (row.consumed_at as string | null) ?? undefined,
    createdAt: String(row.created_at),
  };
}

export function createSupabasePhoneVerificationRepository(): PhoneVerificationRepository | null {
  const client = createAdminSupabaseClient();
  if (!client) return null;

  return {
    async createWithinLimits(input: PhoneVerificationCreateInput, dailyCap: number) {
      // 제한 확인과 저장을 DB 함수 하나로(0092). 따로 세고 넣으면 동시 요청이 제한을 넘는다.
      const { data, error } = await client.rpc("create_phone_verification", {
        p_phone: input.phone,
        p_purpose: input.purpose,
        p_code_hash: input.codeHash,
        p_expires_at: input.expiresAt,
        p_ip_hash: input.ipHash ?? null,
        p_daily_cap: dailyCap,
      });
      if (error) throwDataSourceError("PhoneVerificationRepository.createWithinLimits", error);
      const row = (Array.isArray(data) ? data[0] : data) as { result?: string; out_id?: string | null } | null;
      if (row?.result === "ok" && row.out_id) return { ok: true as const, id: String(row.out_id) };
      const reason = row?.result;
      if (reason === "phone_hour" || reason === "phone_day" || reason === "ip_hour" || reason === "ip_day" || reason === "global") {
        return { ok: false as const, reason };
      }
      throwDataSourceError("PhoneVerificationRepository.createWithinLimits", new Error(`unexpected result: ${String(reason)}`));
    },
    async findById(id) {
      const result = await client.from("phone_verifications").select("*").eq("id", id).maybeSingle();
      const row = unwrapMaybe("PhoneVerificationRepository.findById", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
    async findLatestActive(phone, purpose) {
      const nowIso = new Date().toISOString();
      const result = await client
        .from("phone_verifications")
        .select("*")
        .eq("phone", phone)
        .eq("purpose", purpose)
        .is("consumed_at", null)
        .gt("expires_at", nowIso)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const row = unwrapMaybe("PhoneVerificationRepository.findLatestActive", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
    async incrementAttempt(id) {
      const { data, error } = await client.rpc("increment_phone_verification_attempt", { p_id: id });
      if (error) {
        throwDataSourceError("PhoneVerificationRepository.incrementAttempt", error);
      }
      // 행이 없으면(null) 검증이 실패하도록 큰 수를 반환한다.
      return data === null || data === undefined ? Number.MAX_SAFE_INTEGER : Number(data);
    },
    async markVerified(id) {
      const result = await client
        .from("phone_verifications")
        .update({ verified_at: new Date().toISOString() })
        .eq("id", id);
      if (result.error) {
        throwDataSourceError("PhoneVerificationRepository.markVerified", result.error);
      }
    },
    async markConsumed(id) {
      const result = await client
        .from("phone_verifications")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", id);
      if (result.error) {
        throwDataSourceError("PhoneVerificationRepository.markConsumed", result.error);
      }
    },
    async expire(id) {
      const result = await client
        .from("phone_verifications")
        .update({ expires_at: new Date(0).toISOString() })
        .eq("id", id);
      if (result.error) {
        throwDataSourceError("PhoneVerificationRepository.expire", result.error);
      }
    },
  };
}
