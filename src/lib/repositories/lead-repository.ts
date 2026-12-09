import type { CrudRepository } from "./types";
import type { Lead, LeadGrade } from "@/types";
import { mockLeads } from "@/mocks/leads.mock";
import { InMemoryRepository } from "./mock/base.mock-repository";
import { resolveRepository } from "@/lib/data/resolve-repository";
import { createSupabaseLeadRepository } from "./supabase/lead.supabase-repository";

export type LeadInput = Partial<Omit<Lead, "id" | "createdAt">> & { userId: string; name: string };

export interface LeadFilter {
  /** 한 회원의 리드만(회원 상세용). 전체를 읽어 찾으면 PostgREST 1000행 밖의 회원은 못 찾는다. */
  userId?: string;
  grade?: LeadGrade;
  status?: Lead["status"];
}

export interface LeadRepository extends CrudRepository<Lead, LeadInput, LeadFilter> {
  /**
   * 모든 리드의 회원 · 점수만(통계 집계용). findAll 은 이름 · 지역을 붙이느라 무겁고 1000행에서 잘린다.
   * 1000행씩 나눠 끝까지 읽는다.
   */
  listScores(): Promise<{ userId: string; totalScore: number }[]>;
}

function createMockLeadRepository(): LeadRepository {
  const base = new InMemoryRepository<Lead, LeadInput, LeadFilter>({
    initialData: mockLeads,
    idPrefix: "lead",
    applyFilter: (item, filter) => {
      if (filter.userId && item.userId !== filter.userId) return false;
      if (filter.grade && item.score.grade !== filter.grade) return false;
      if (filter.status && item.status !== filter.status) return false;
      return true;
    },
    buildEntity: (input, id) => {
      const now = new Date().toISOString();
      return {
        ...input,
        id,
        userId: input.userId,
        name: input.name,
        recentActionLabel: input.recentActionLabel ?? "",
        status: input.status ?? "new",
        score: input.score ?? { totalScore: 0, grade: "D", signals: [] },
        lastActivityAt: input.lastActivityAt ?? now,
        createdAt: now,
      } satisfies Lead;
    },
    applyUpdate: (item, input) => ({ ...item, ...input }),
  });
  // 메서드가 클래스 프로토타입에 있어 펼치기({...base})로는 빠진다 → 인스턴스에 덧붙인다.
  return Object.assign(base, {
    listScores: async () => (await base.findAll()).map((lead) => ({ userId: lead.userId, totalScore: lead.score.totalScore })),
  });
}

let repository: LeadRepository | null = null;

export function getLeadRepository(): LeadRepository {
  if (!repository) {
    repository = resolveRepository("LeadRepository", {
      mock: createMockLeadRepository,
      supabase: createSupabaseLeadRepository,
    });
  }
  return repository;
}
