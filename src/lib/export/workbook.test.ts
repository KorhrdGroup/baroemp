import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";

// 서버 전용 표시(server-only)는 시험에서 빈 모듈로
require.cache[require.resolve("server-only")] = { exports: {} } as NodeJS.Module;

async function load() {
  return import("./workbook");
}

test("잘리지 않았으면 안내 없음, 잘렸으면 상한을 적는다", async () => {
  const { truncationNotice } = await load();
  assert.equal(truncationNotice({ truncated: false, maxRows: 100_000 }), undefined);
  assert.match(truncationNotice({ truncated: true, maxRows: 100_000 }) ?? "", /상한 100,000건에서 잘림/);
});

test("안내가 있으면 첫 줄에 적고 헤더 · 고정 · 거르기는 한 줄 아래로", async () => {
  const { buildWorkbook } = await load();
  const columns = [
    { header: "ID", value: (r: { id: string }) => r.id },
    { header: "값", value: (r: { id: string }) => r.id.length },
  ];
  const buffer = await buildWorkbook([
    { name: "목록", rows: [{ id: "a" }, { id: "bb" }], columns, notice: "※ 상한 2건에서 잘림" },
    { name: "보통", rows: [{ id: "c" }], columns },
  ]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const cut = wb.getWorksheet("목록")!;
  assert.equal(cut.getRow(1).getCell(1).value, "※ 상한 2건에서 잘림");
  assert.equal(cut.getRow(2).getCell(1).value, "ID");
  assert.equal(cut.getRow(3).getCell(1).value, "a");
  assert.equal(cut.getRow(4).getCell(2).value, 2);
  assert.equal(cut.views[0]?.state === "frozen" ? cut.views[0].ySplit : undefined, 2);

  const plain = wb.getWorksheet("보통")!;
  assert.equal(plain.getRow(1).getCell(1).value, "ID");
  assert.equal(plain.getRow(2).getCell(1).value, "c");
  assert.equal(plain.views[0]?.state === "frozen" ? plain.views[0].ySplit : undefined, 1);
});
