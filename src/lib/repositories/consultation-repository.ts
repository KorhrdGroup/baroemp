import type { CrudRepository } from "./types";
import type { Consultation } from "@/types";
import { mockConsultations } from "@/mocks/consultations.mock";
import { InMemoryRepository } from "./mock/base.mock-repository";
import { resolveRepository } from "@/lib/data/resolve-repository";
import { createSupabaseConsultationRepository } from "./supabase/consultation.supabase-repository";

export type ConsultationInput = Partial<
  Omit<Consultation, "id" | "createdAt" | "updatedAt">
> & {
  userId: string;
  channel: Consultation["channel"];
};

export type ConsultationRepository = CrudRepository<
  Consultation,
  ConsultationInput,
  { userId?: string }
>;

let repository: ConsultationRepository | null = null;

function createMockConsultationRepository(): ConsultationRepository {
  return new InMemoryRepository<
    Consultation,
    ConsultationInput,
    { userId?: string }
  >({
    initialData: mockConsultations,
    idPrefix: "consult",
    applyFilter: (item, filter) =>
      !filter.userId || item.userId === filter.userId,
    buildEntity: (input, id) => {
      const now = new Date().toISOString();
      return {
        ...input,
        id,
        userId: input.userId,
        channel: input.channel,
        status: input.status ?? "requested",
        createdAt: now,
        updatedAt: now,
      } satisfies Consultation;
    },
    applyUpdate: (item, input) => ({
      ...item,
      ...input,
      updatedAt: new Date().toISOString(),
    }),
  });
}

/** 운영(Supabase)에서는 상담 신청 표(consultation_requests)를 읽는다. 읽기 전용. */
export function getConsultationRepository(): ConsultationRepository {
  if (!repository) {
    repository = resolveRepository("ConsultationRepository", {
      mock: createMockConsultationRepository,
      supabase: createSupabaseConsultationRepository,
    });
  }
  return repository;
}
