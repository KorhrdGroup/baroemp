import type { PhoneVerification, PhoneVerificationCreateInput, PhoneVerificationPurpose } from "@/types";
import { resolveRepository } from "@/lib/data/resolve-repository";
import { createSupabasePhoneVerificationRepository } from "./supabase/phone-verification.supabase-repository";

/** 발송 제한에 걸린 이유. 번호 · 보낸 곳(IP) · 전체 하루 한도. */
export type PhoneSendBlockReason = "phone_hour" | "phone_day" | "ip_hour" | "ip_day" | "global";

export type PhoneVerificationCreateResult =
  | { ok: true; id: string }
  | { ok: false; reason: PhoneSendBlockReason };

export interface PhoneVerificationRepository {
  /** 발송 제한을 확인하면서 발급 기록을 만든다(한 번에, 동시 요청에도 어긋나지 않게). dailyCap 은 전체 하루 한도. */
  createWithinLimits(input: PhoneVerificationCreateInput, dailyCap: number): Promise<PhoneVerificationCreateResult>;
  findById(id: string): Promise<PhoneVerification | null>;
  /** 아직 만료되지 않고 소비되지 않은 가장 최근 발급 1건 */
  findLatestActive(phone: string, purpose: PhoneVerificationPurpose): Promise<PhoneVerification | null>;
  incrementAttempt(id: string): Promise<number>;
  markVerified(id: string): Promise<void>;
  markConsumed(id: string): Promise<void>;
  /** 시도 초과 등으로 즉시 폐기 (expires_at을 과거로) */
  expire(id: string): Promise<void>;
}

function createMockPhoneVerificationRepository(): PhoneVerificationRepository {
  const store: PhoneVerification[] = [];
  const ipHashes = new Map<string, string>();

  return {
    async createWithinLimits(input, dailyCap) {
      const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
      const samePhone = (since: string) => store.filter((v) => v.phone === input.phone && v.createdAt >= since).length;
      if (samePhone(ago(60 * 60 * 1000)) >= 5) return { ok: false, reason: "phone_hour" };
      if (samePhone(ago(24 * 60 * 60 * 1000)) >= 10) return { ok: false, reason: "phone_day" };
      if (input.ipHash && input.purpose !== "points") {
        const sameIp = (since: string) =>
          store.filter((v) => ipHashes.get(v.id) === input.ipHash && v.purpose !== "points" && v.createdAt >= since).length;
        if (sameIp(ago(60 * 60 * 1000)) >= 30) return { ok: false, reason: "ip_hour" };
        if (sameIp(ago(24 * 60 * 60 * 1000)) >= 100) return { ok: false, reason: "ip_day" };
      }
      if (dailyCap > 0 && store.filter((v) => v.purpose === input.purpose && v.createdAt >= ago(24 * 60 * 60 * 1000)).length >= dailyCap) {
        return { ok: false, reason: "global" };
      }
      const now = new Date().toISOString();
      const created: PhoneVerification = {
        id: `pverif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        phone: input.phone,
        purpose: input.purpose,
        codeHash: input.codeHash,
        expiresAt: input.expiresAt,
        attemptCount: 0,
        createdAt: now,
      };
      store.unshift(created);
      if (input.ipHash) ipHashes.set(created.id, input.ipHash);
      return { ok: true, id: created.id };
    },
    async findById(id) {
      return store.find((v) => v.id === id) ?? null;
    },
    async findLatestActive(phone, purpose) {
      const now = Date.now();
      const candidates = store
        .filter(
          (v) =>
            v.phone === phone &&
            v.purpose === purpose &&
            !v.consumedAt &&
            new Date(v.expiresAt).getTime() > now,
        )
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      return candidates[0] ?? null;
    },
    async incrementAttempt(id) {
      const record = store.find((v) => v.id === id);
      if (!record) return 0;
      record.attemptCount += 1;
      return record.attemptCount;
    },
    async markVerified(id) {
      const record = store.find((v) => v.id === id);
      if (record) record.verifiedAt = new Date().toISOString();
    },
    async markConsumed(id) {
      const record = store.find((v) => v.id === id);
      if (record) record.consumedAt = new Date().toISOString();
    },
    async expire(id) {
      const record = store.find((v) => v.id === id);
      if (record) record.expiresAt = new Date(0).toISOString();
    },
  };
}

let repository: PhoneVerificationRepository | null = null;

export function getPhoneVerificationRepository(): PhoneVerificationRepository {
  if (!repository) {
    repository = resolveRepository("PhoneVerificationRepository", {
      mock: createMockPhoneVerificationRepository,
      supabase: createSupabasePhoneVerificationRepository,
    });
  }
  return repository;
}
