import { test } from "node:test";
import assert from "node:assert/strict";
import {
  consultationStatusForPointDecision,
  syncConsultationForPointDecision,
  type PointConsultationSyncStore,
} from "./point-use-sync";

const REQ = "0b3f6a2e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const topicFor = (id: string) => `[바로취업_포인트] 학점은행제 · 30,000P 사용 신청 (한평생)\n상담 뒤 … 신청 번호 ${id}`;

function fakeStore(over: Partial<PointConsultationSyncStore> = {}) {
  const updates: [string, string][] = [];
  const store: PointConsultationSyncStore = {
    linkedConsultationId: async () => ({ id: "c1" }),
    consultationsMentioning: async () => ({ rows: [] }),
    updateStatus: async (id, status) => {
      updates.push([id, status]);
      return { updated: 1 };
    },
    ...over,
  };
  return { store, updates };
}

test("사용 처리 → 상담 완료, 취소 → 취소", () => {
  assert.equal(consultationStatusForPointDecision("used"), "done");
  assert.equal(consultationStatusForPointDecision("cancelled"), "cancelled");
});

test("연결된 상담 줄(consultation_request_id)의 상태를 맞춘다", async () => {
  const { store, updates } = fakeStore();
  assert.deepEqual(await syncConsultationForPointDecision(store, REQ, "used"), { ok: true, consultationId: "c1", status: "done" });
  assert.deepEqual(updates, [["c1", "done"]]);
});

test("연결이 끊겼으면 내용의 신청 번호가 정확히 같은 포인트 줄을 찾는다", async () => {
  const { store, updates } = fakeStore({
    linkedConsultationId: async () => ({ id: null }),
    consultationsMentioning: async () => ({
      rows: [
        { id: "other", topic: "일반 상담 — 신청 번호 " + REQ }, // 포인트 줄이 아님
        { id: "c9", topic: topicFor(REQ) },
      ],
    }),
  });
  const r = await syncConsultationForPointDecision(store, REQ, "cancelled");
  assert.deepEqual(r, { ok: true, consultationId: "c9", status: "cancelled" });
  assert.deepEqual(updates, [["c9", "cancelled"]]);
});

test("상담 줄이 없으면 아무것도 바꾸지 않는다", async () => {
  const { store, updates } = fakeStore({ linkedConsultationId: async () => ({ id: null }) });
  assert.deepEqual(await syncConsultationForPointDecision(store, REQ, "used"), { ok: true, consultationId: null });
  assert.deepEqual(updates, []);
});

test("읽기 · 쓰기 실패는 던지지 않고 이유를 돌려준다(포인트 처리는 성공으로 둔다)", async () => {
  const readFail = fakeStore({ linkedConsultationId: async () => ({ id: null, error: "boom" }) });
  const r1 = await syncConsultationForPointDecision(readFail.store, REQ, "used");
  assert.equal(r1.ok, false);
  const writeFail = fakeStore({ updateStatus: async () => ({ updated: 0, error: "denied" }) });
  const r2 = await syncConsultationForPointDecision(writeFail.store, REQ, "used");
  assert.match(!r2.ok ? r2.error : "", /denied/);
  const thrown = fakeStore({
    linkedConsultationId: async () => {
      throw new Error("network");
    },
  });
  const r3 = await syncConsultationForPointDecision(thrown.store, REQ, "used");
  assert.match(!r3.ok ? r3.error : "", /network/);
});
