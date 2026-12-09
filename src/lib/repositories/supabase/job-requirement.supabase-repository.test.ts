import { test } from "node:test";
import assert from "node:assert/strict";
import type { JobRequirementInput } from "@/types";
import { replaceJobRequirements } from "./job-requirement.supabase-repository";

type Op =
  | { kind: "upsert"; rows: Record<string, unknown>[]; onConflict?: string }
  | { kind: "delete"; filters: [string, ...unknown[]][] };

/** supabase-js 의 쓰는 부분만 흉내 낸다: upsert(...).select() · delete().eq().not() (await 하면 결과). */
function fakeClient(options: { upsertError?: { message: string; code?: string }; deleteError?: { message: string } } = {}) {
  const ops: Op[] = [];
  const client = {
    from(table: string) {
      assert.equal(table, "job_requirements");
      return {
        upsert(rows: Record<string, unknown>[], opts?: { onConflict?: string }) {
          ops.push({ kind: "upsert", rows, onConflict: opts?.onConflict });
          return {
            select: async () =>
              options.upsertError
                ? { data: null, error: options.upsertError }
                : { data: rows.map((r, i) => ({ id: `id-${i}`, created_at: "2026-12-09T00:00:00Z", ...r })), error: null },
          };
        },
        delete() {
          const op: Op = { kind: "delete", filters: [] };
          ops.push(op);
          const chain = {
            eq(col: string, value: unknown) {
              op.filters.push(["eq", col, value]);
              return chain;
            },
            not(col: string, operator: string, value: unknown) {
              op.filters.push(["not", col, operator, value]);
              return chain;
            },
            then(resolve: (v: { error: unknown }) => unknown) {
              return Promise.resolve({ error: options.deleteError ?? null }).then(resolve);
            },
          };
          return chain;
        },
      };
    },
  };
  return { client: client as never, ops };
}

const item = (requirementId: string, level: JobRequirementInput["requirementLevel"] = "REQUIRED"): JobRequirementInput => ({
  jobId: "job-1",
  requirementId,
  requirementLevel: level,
  sourceText: "본문",
  confidence: 0.9,
});

test("지우고 넣기 대신 (job_id, requirement_id) upsert 뒤, 이번 결과에 없는 요구조건만 지운다", async () => {
  const { client, ops } = fakeClient();
  const saved = await replaceJobRequirements(client, "job-1", [item("r1"), item("r2", "PREFERRED")]);
  assert.equal(saved.length, 2);
  assert.deepEqual(saved.map((s) => s.requirementId), ["r1", "r2"]);

  assert.equal(ops[0].kind, "upsert");
  assert.equal(ops[0].kind === "upsert" && ops[0].onConflict, "job_id,requirement_id");
  assert.equal(ops[1].kind, "delete");
  assert.deepEqual(ops[1].kind === "delete" && ops[1].filters, [
    ["eq", "job_id", "job-1"],
    ["not", "requirement_id", "in", "(r1,r2)"],
  ]);
});

test("같은 요구조건이 두 번 오면 하나만 보낸다(한 문장 upsert 안 중복은 Postgres 가 거부)", async () => {
  const { client, ops } = fakeClient();
  await replaceJobRequirements(client, "job-1", [item("r1", "MENTIONED"), item("r1", "REQUIRED")]);
  const upsert = ops[0];
  assert.ok(upsert.kind === "upsert");
  assert.equal(upsert.rows.length, 1);
  assert.equal(upsert.rows[0].requirement_level, "REQUIRED");
});

test("추출 결과가 비면 넣지 않고 그 공고 요구조건을 다 지운다", async () => {
  const { client, ops } = fakeClient();
  assert.deepEqual(await replaceJobRequirements(client, "job-1", []), []);
  assert.equal(ops.length, 1);
  assert.deepEqual(ops[0].kind === "delete" && ops[0].filters, [["eq", "job_id", "job-1"]]);
});

test("upsert 가 실패하면 지우지 않고 던진다", async () => {
  const { client, ops } = fakeClient({ upsertError: { message: "duplicate key value", code: "23505" } });
  await assert.rejects(replaceJobRequirements(client, "job-1", [item("r1")]), /replaceForJob\(upsert\)/);
  assert.equal(ops.filter((o) => o.kind === "delete").length, 0);
});
