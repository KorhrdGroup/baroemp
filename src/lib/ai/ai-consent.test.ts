import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_CONSENT_REQUIRED, aiConsentRequired, decideAiConsent, isAiConsentRequired, runWithAiConsent } from "./ai-consent";

test("동의 필요 값은 code 로 구분된다", () => {
  assert.deepEqual(aiConsentRequired(), { code: "AI_CONSENT_REQUIRED" });
  assert.equal(AI_CONSENT_REQUIRED, "AI_CONSENT_REQUIRED");
  assert.equal(isAiConsentRequired(aiConsentRequired()), true);
  // AI 결과 · 다른 오류 값은 동의 필요로 보지 않는다
  for (const v of [null, undefined, "AI_CONSENT_REQUIRED", { error: "x" }, { code: "OTHER" }, { score: 80, improvements: [] }]) {
    assert.equal(isAiConsentRequired(v), false);
  }
});

test("외부 AI 를 쓰면 동의 시각이 있어야 통과", () => {
  assert.deepEqual(decideAiConsent({ externalAi: true, consentAt: undefined }), aiConsentRequired());
  assert.deepEqual(decideAiConsent({ externalAi: true, consentAt: null }), aiConsentRequired());
  assert.deepEqual(decideAiConsent({ externalAi: true, consentAt: "" }), aiConsentRequired());
  assert.equal(decideAiConsent({ externalAi: true, consentAt: "2026-12-10T00:00:00.000Z" }), null);
});

test("외부 AI 를 안 쓰는 환경(키 없음 · Mock)은 묻지 않는다", () => {
  assert.equal(decideAiConsent({ externalAi: false, consentAt: undefined }), null);
});

test("runWithAiConsent: 동의돼 있으면 창 없이 결과 그대로", async () => {
  let asked = 0;
  const out = await runWithAiConsent(
    async () => ({ summary: "ok" }),
    async () => {
      asked++;
      return true;
    },
  );
  assert.deepEqual(out, { summary: "ok" });
  assert.equal(asked, 0);
});

test("runWithAiConsent: 동의 필요 → 창에서 동의 → 같은 동작을 한 번 더 불러 결과", async () => {
  let calls = 0;
  let consented = false;
  const out = await runWithAiConsent(
    async () => {
      calls++;
      return consented ? { summary: "ok" } : aiConsentRequired();
    },
    async () => {
      consented = true; // 창이 저장까지 마친 뒤 true
      return true;
    },
  );
  assert.deepEqual(out, { summary: "ok" });
  assert.equal(calls, 2);
});

test("runWithAiConsent: 창에서 취소하면 다시 부르지 않고 null", async () => {
  let calls = 0;
  const out = await runWithAiConsent(
    async () => {
      calls++;
      return aiConsentRequired();
    },
    async () => false,
  );
  assert.equal(out, null);
  assert.equal(calls, 1);
});

test("runWithAiConsent: 동의했는데도 서버가 또 동의 필요면(저장 실패 등) 안내를 띄우고 null, 세 번째는 부르지 않는다", async () => {
  let calls = 0;
  let notified = 0;
  const out = await runWithAiConsent(
    async () => {
      calls++;
      return aiConsentRequired();
    },
    async () => true,
    () => notified++,
  );
  assert.equal(out, null);
  assert.equal(calls, 2);
  assert.equal(notified, 1);
});

test("runWithAiConsent: 취소 · 정상 결과에는 안내를 띄우지 않는다", async () => {
  let notified = 0;
  const notify = () => notified++;
  assert.equal(await runWithAiConsent(async () => aiConsentRequired(), async () => false, notify), null);
  let consented = false;
  const out = await runWithAiConsent(
    async () => (consented ? { ok: 1 } : aiConsentRequired()),
    async () => (consented = true),
    notify,
  );
  assert.deepEqual(out, { ok: 1 });
  assert.equal(notified, 0);
});
