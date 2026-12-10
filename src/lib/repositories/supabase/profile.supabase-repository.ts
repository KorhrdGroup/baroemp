import type { Profile } from "@/types";
import type { ProfileRepository } from "../profile-repository";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { unwrapMaybe } from "./query-helpers";

/** 칸이 없으면(0121 적용 전 — select("*") 에 키가 없음) undefined, 있으면 값 또는 null */
function optionalColumn(row: Record<string, unknown>, key: string): string | null | undefined {
  return key in row ? ((row[key] as string | null) ?? null) : undefined;
}

function mapRow(row: Record<string, unknown>): Profile {
  return {
    id: String(row.id),
    name: (row.name as string | null) ?? undefined,
    phone: (row.phone as string | null) ?? undefined,
    email: (row.email as string | null) ?? undefined,
    birthYear: (row.birth_year as number | null) ?? undefined,
    gender: (row.gender as string | null) ?? undefined,
    regionSido: (row.region_sido as string | null) ?? undefined,
    regionSigungu: (row.region_sigungu as string | null) ?? undefined,
    role: (row.role as Profile["role"]) ?? "USER",
    marketingConsent: Boolean(row.marketing_consent),
    marketingConsentAt: (row.marketing_consent_at as string | null) ?? undefined,
    privacyConsentAt: (row.privacy_consent_at as string | null) ?? undefined,
    aiConsentAt: (row.ai_consent_at as string | null) ?? undefined,
    termsAgreedAt: optionalColumn(row, "terms_agreed_at"),
    termsVersion: optionalColumn(row, "terms_version"),
    privacyAgreedAt: optionalColumn(row, "privacy_agreed_at"),
    locationConsentAt: optionalColumn(row, "location_consent_at"),
    isTestAccount: Boolean(row.is_test),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastActiveAt: (row.last_active_at as string | null) ?? undefined,
  };
}

export function createSupabaseProfileRepository(): ProfileRepository | null {
  const client = createAdminSupabaseClient();
  if (!client) return null;

  return {
    async findById(userId: string) {
      const result = await client.from("profiles").select("*").eq("id", userId).maybeSingle();
      const row = unwrapMaybe("ProfileRepository.findById", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
    async update(userId, patch) {
      const payload: Record<string, unknown> = {};
      if (patch.name !== undefined) payload.name = patch.name;
      if (patch.phone !== undefined) payload.phone = patch.phone;
      if (patch.email !== undefined) payload.email = patch.email;
      if (patch.marketingConsent !== undefined) {
        payload.marketing_consent = patch.marketingConsent;
        payload.marketing_consent_at = patch.marketingConsentAt ?? null;
      }
      // null = 철회(비움). undefined 면 건드리지 않는다.
      if (patch.aiConsentAt !== undefined) payload.ai_consent_at = patch.aiConsentAt;
      // 동의 칸(0121). 칸이 없으면 PostgREST 가 PGRST204 로 거절한다 — 부르는 쪽이 실패로 다룬다.
      if (patch.termsAgreedAt !== undefined) payload.terms_agreed_at = patch.termsAgreedAt;
      if (patch.termsVersion !== undefined) payload.terms_version = patch.termsVersion;
      if (patch.privacyAgreedAt !== undefined) payload.privacy_agreed_at = patch.privacyAgreedAt;
      if (patch.locationConsentAt !== undefined) payload.location_consent_at = patch.locationConsentAt;
      if (Object.keys(payload).length === 0) return this.findById(userId);

      const result = await client.from("profiles").update(payload).eq("id", userId).select("*").maybeSingle();
      const row = unwrapMaybe("ProfileRepository.update", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
  };
}
