import type { JobRequirement, JobRequirementInput } from "@/types";
import type { JobRequirementRepository } from "../job-requirement-repository";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { throwDataSourceError } from "@/lib/data/errors";
import { unwrapList, unwrapMaybe } from "./query-helpers";

function mapRow(row: Record<string, unknown>): JobRequirement {
  return {
    id: String(row.id),
    jobId: String(row.job_id),
    requirementId: String(row.requirement_id),
    requirementLevel: (row.requirement_level as JobRequirement["requirementLevel"]) ?? "MENTIONED",
    sourceText: (row.source_text as string | null) ?? undefined,
    confidence: Number(row.confidence ?? 1),
    createdAt: String(row.created_at),
  };
}

function toRow(input: Partial<JobRequirementInput>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (input.jobId !== undefined) row.job_id = input.jobId;
  if (input.requirementId !== undefined) row.requirement_id = input.requirementId;
  if (input.requirementLevel !== undefined) row.requirement_level = input.requirementLevel;
  if (input.sourceText !== undefined) row.source_text = input.sourceText;
  if (input.confidence !== undefined) row.confidence = input.confidence;
  return row;
}

const CHUNK_SIZE = 200;

type AdminClient = NonNullable<ReturnType<typeof createAdminSupabaseClient>>;

/**
 * 공고 하나의 요구조건을 이번 추출 결과로 맞춘다.
 * 예전에는 "다 지우고 넣기"였다. 같은 공고를 두 요청이 동시에 다시 쓰면(같은 직종 경력 갭 분석이 겹칠 때)
 * 한쪽이 지운 뒤 넣기 전에 다른 쪽이 넣어 (job_id, requirement_id) 유일 조건 위반(23505)으로 통계 계산이 깨졌다.
 * 이제 (job_id, requirement_id) 로 upsert 하고, 이번 결과에 없는 요구조건만 지운다 — 동시에 돌아도 둘 다 성공하고,
 * 지우고 넣는 사이에 그 공고의 요구조건이 잠깐 비는 일도 없다.
 */
export async function replaceJobRequirements(
  client: AdminClient,
  jobId: string,
  newItems: JobRequirementInput[],
): Promise<JobRequirement[]> {
  // 한 문장 upsert 안에 같은 (job_id, requirement_id) 가 두 번 있으면 Postgres 가 거부한다(21000) — 뒤의 것 하나만.
  const byRequirement = new Map<string, JobRequirementInput>();
  for (const item of newItems) byRequirement.set(item.requirementId, { ...item, jobId });
  const items = [...byRequirement.values()];

  let saved: JobRequirement[] = [];
  if (items.length > 0) {
    const now = new Date().toISOString();
    const rows = items.map((input) => ({ ...toRow(input), created_at: now }));
    const { data, error } = await client
      .from("job_requirements")
      .upsert(rows, { onConflict: "job_id,requirement_id" })
      .select("*");
    if (error) throwDataSourceError("JobRequirementRepository.replaceForJob(upsert)", error);
    saved = (data ?? []).map((row) => mapRow(row as Record<string, unknown>));
  }

  // 이번 추출에 없는 요구조건은 지운다(공고 본문이 바뀌어 빠진 조건).
  let remove = client.from("job_requirements").delete().eq("job_id", jobId);
  if (items.length > 0) remove = remove.not("requirement_id", "in", `(${items.map((i) => i.requirementId).join(",")})`);
  const { error: deleteError } = await remove;
  if (deleteError) throwDataSourceError("JobRequirementRepository.replaceForJob(delete)", deleteError);

  return saved;
}

export function createSupabaseJobRequirementRepository(): JobRequirementRepository | null {
  const client = createAdminSupabaseClient();
  if (!client) return null;

  return {
    async findAll(filter) {
      let query = client.from("job_requirements").select("*");
      if (filter?.jobId) query = query.eq("job_id", filter.jobId);
      if (filter?.requirementId) query = query.eq("requirement_id", filter.requirementId);
      const result = await query;
      const rows = unwrapList("JobRequirementRepository.findAll", result);
      return rows.map((row) => mapRow(row as Record<string, unknown>));
    },
    async findById(id) {
      const result = await client.from("job_requirements").select("*").eq("id", id).maybeSingle();
      const row = unwrapMaybe("JobRequirementRepository.findById", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
    async create(input) {
      const { data, error } = await client
        .from("job_requirements")
        .upsert({ ...toRow(input), created_at: new Date().toISOString() }, { onConflict: "job_id,requirement_id" })
        .select("*")
        .single();
      if (error || !data) throwDataSourceError("JobRequirementRepository.create", error ?? new Error("no data returned"));
      return mapRow(data as Record<string, unknown>);
    },
    async update(id, input) {
      const result = await client.from("job_requirements").update(toRow(input)).eq("id", id).select("*").maybeSingle();
      const row = unwrapMaybe("JobRequirementRepository.update", result);
      return row ? mapRow(row as Record<string, unknown>) : null;
    },
    async remove(id) {
      const { error } = await client.from("job_requirements").delete().eq("id", id);
      if (error) throwDataSourceError("JobRequirementRepository.remove", error);
      return true;
    },
    async findByJobIds(jobIds) {
      if (jobIds.length === 0) return [];
      const chunks: string[][] = [];
      for (let i = 0; i < jobIds.length; i += CHUNK_SIZE) chunks.push(jobIds.slice(i, i + CHUNK_SIZE));
      const all: JobRequirement[] = [];
      for (const chunk of chunks) {
        const result = await client.from("job_requirements").select("*").in("job_id", chunk);
        const rows = unwrapList("JobRequirementRepository.findByJobIds", result);
        all.push(...rows.map((row) => mapRow(row as Record<string, unknown>)));
      }
      return all;
    },
    async replaceForJob(jobId, newItems) {
      return replaceJobRequirements(client, jobId, newItems);
    },
  };
}
