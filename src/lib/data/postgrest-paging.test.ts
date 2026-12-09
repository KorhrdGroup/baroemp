import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchAllPages, fetchAllPagesWithInfo, ilikeAnyFilter, isRangeNotSatisfiable, quotePostgrestValue, readPageWithTotal } from "./postgrest-paging";

/** 1000행 제한을 흉내 내는 가짜 표: range(from, to) 를 받아 그 구간만 준다. */
function fakeTable(total: number, failAtFrom?: number) {
  const calls: [number, number][] = [];
  const rows = Array.from({ length: total }, (_, i) => ({ n: i }));
  const fetchPage = async (from: number, to: number) => {
    calls.push([from, to]);
    if (failAtFrom !== undefined && from === failAtFrom) return { data: null, error: { message: "boom" } };
    return { data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null };
  };
  return { calls, fetchPage };
}

test("1000행을 넘는 표도 끝까지 나눠 읽는다(2,500행 → 3번)", async () => {
  const t = fakeTable(2500);
  const rows = await fetchAllPages("t", t.fetchPage);
  assert.equal(rows.length, 2500);
  assert.equal(rows[2499].n, 2499);
  assert.deepEqual(t.calls, [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
  ]);
});

test("딱 1000행이면 빈 쪽을 한 번 더 확인하고 멈춘다", async () => {
  const t = fakeTable(1000);
  const rows = await fetchAllPages("t", t.fetchPage);
  assert.equal(rows.length, 1000);
  assert.equal(t.calls.length, 2);
});

test("빈 표는 한 번만 묻는다", async () => {
  const t = fakeTable(0);
  assert.deepEqual(await fetchAllPages("t", t.fetchPage), []);
  assert.equal(t.calls.length, 1);
});

test("중간에 오류가 나면 반쯤 읽은 결과 대신 오류를 던진다", async () => {
  const t = fakeTable(2500, 1000);
  await assert.rejects(() => fetchAllPages("export.resumes", t.fetchPage), /export\.resumes.*boom/);
});

test("maxRows 를 넘겨 읽지 않는다(상한에 닿으면 한 줄만 더 물어 잘렸는지 확인)", async () => {
  const t = fakeTable(5000);
  const warnings = captureWarn();
  const rows = await fetchAllPages("t", t.fetchPage, { maxRows: 1500 });
  warnings.restore();
  assert.equal(rows.length, 1500);
  assert.deepEqual(t.calls, [
    [0, 999],
    [1000, 1499],
    [1500, 1500],
  ]);
  assert.equal(warnings.messages.length, 1);
  assert.match(warnings.messages[0], /\[t\] 상한 1,500건에서 잘림/);
});

function captureWarn() {
  const messages: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    messages.push(args.map(String).join(" "));
  };
  return { messages, restore: () => (console.warn = original) };
}

test("상한에 딱 맞는 표는 잘림으로 알리지 않는다", async () => {
  const t = fakeTable(1500);
  const warnings = captureWarn();
  const res = await fetchAllPagesWithInfo("t", t.fetchPage, { maxRows: 1500 });
  warnings.restore();
  assert.equal(res.rows.length, 1500);
  assert.equal(res.truncated, false);
  assert.deepEqual(warnings.messages, []);
});

test("상한보다 많으면 truncated · onTruncated:throw 면 던진다", async () => {
  const warnings = captureWarn();
  const res = await fetchAllPagesWithInfo("export.resumes", fakeTable(2500).fetchPage, { maxRows: 2000 });
  warnings.restore();
  assert.equal(res.truncated, true);
  assert.equal(res.maxRows, 2000);
  assert.equal(res.rows.length, 2000);
  await assert.rejects(
    () => fetchAllPages("job-alert", fakeTable(2500).fetchPage, { maxRows: 2000, onTruncated: "throw" }),
    /상한 2,000건에서 잘림/,
  );
});

test("PGRST103(범위 밖 쪽)만 빈 쪽으로 본다", () => {
  assert.equal(isRangeNotSatisfiable({ code: "PGRST103", message: "Requested range not satisfiable" }), true);
  assert.equal(isRangeNotSatisfiable({ code: "PGRST116" }), false);
  assert.equal(isRangeNotSatisfiable(null), false);
  assert.equal(isRangeNotSatisfiable("PGRST103"), false);
});

test("값을 따옴표로 감싸고 \\ 와 \" 만 이스케이프한다", () => {
  assert.equal(quotePostgrestValue("seoul"), '"seoul"');
  assert.equal(quotePostgrestValue('a"b'), '"a\\"b"');
  assert.equal(quotePostgrestValue("a\\b"), '"a\\\\b"');
  assert.equal(quotePostgrestValue("(주),a.b"), '"(주),a.b"');
});

test("검색어 or 조건: 괄호 · 쉼표 · 점이 문법을 깨지 않고, %·_ 는 글자 그대로 찾는다", () => {
  assert.equal(ilikeAnyFilter(["name", "email"], "(주)"), 'name.ilike."%(주)%",email.ilike."%(주)%"');
  assert.equal(ilikeAnyFilter(["name"], "a,b.c"), 'name.ilike."%a,b.c%"');
  assert.equal(ilikeAnyFilter(["name"], "50%"), 'name.ilike."%50\\\\%%"');
  assert.equal(ilikeAnyFilter(["email"], "kim_1"), 'email.ilike."%kim\\\\_1%"');
  assert.equal(ilikeAnyFilter(["name"], 'a"b'), 'name.ilike."%a\\"b%"');
});

test("검색어가 비었거나 * 뿐이면 조건 없음", () => {
  assert.equal(ilikeAnyFilter(["name"], ""), null);
  assert.equal(ilikeAnyFilter(["name"], "   "), null);
  assert.equal(ilikeAnyFilter(["name"], "**"), null);
  assert.equal(ilikeAnyFilter(["name"], undefined), null);
  assert.equal(ilikeAnyFilter(["name"], "a*b"), 'name.ilike."%ab%"');
});

test("readPageWithTotal: 범위 밖 쪽은 빈 쪽 + 같은 조건으로 센 전체 수, 다른 오류는 던진다", async () => {
  let counted = 0;
  const countAll = async () => {
    counted += 1;
    return { count: 41, error: null };
  };
  const out = await readPageWithTotal(
    "users",
    async () => ({ data: null, error: { code: "PGRST103", message: "Requested range not satisfiable" }, count: null }),
    countAll,
  );
  assert.deepEqual(out, { rows: [], total: 41 });
  assert.equal(counted, 1);

  const ok = await readPageWithTotal("users", async () => ({ data: [{ id: 1 }], error: null, count: 41 }), countAll);
  assert.deepEqual(ok, { rows: [{ id: 1 }], total: 41 });
  assert.equal(counted, 1, "정상 쪽에서는 따로 세지 않는다");

  await assert.rejects(
    () => readPageWithTotal("users", async () => ({ data: null, error: { code: "42501", message: "denied" }, count: null }), countAll),
    /users.*denied/,
  );
});
