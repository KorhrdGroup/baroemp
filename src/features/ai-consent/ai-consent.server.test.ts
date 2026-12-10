import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// 가짜(메모리) 저장소로만 돈다 — 운영 DB 에 닿지 않게 모드를 고정한다(저장소는 처음 부를 때 모드를 본다).
process.env.DATA_SOURCE_MODE = "mock";
// "server-only" 표시 모듈은 Node 테스트에서 바로 못 연다. 빈 것으로 바꿔 끼운다.
require.cache[require.resolve("server-only")] = { exports: {} } as NodeJS.Module;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const server = require("./ai-consent.server") as typeof import("./ai-consent.server");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getProfileRepository } = require("@/lib/repositories/profile-repository") as typeof import("@/lib/repositories/profile-repository");

const USER = "user-1001"; // 가짜 시드 회원

function withKey<T>(key: string | undefined, fn: () => Promise<T>): Promise<T> {
  const before = process.env.ANTHROPIC_API_KEY;
  if (key === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = key;
  return fn().finally(() => {
    if (before === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = before;
  });
}

test("외부 AI 키가 있고 동의 전이면 AI_CONSENT_REQUIRED", async () => {
  await getProfileRepository().update(USER, { aiConsentAt: null });
  const gate = await withKey("test-key", () => server.checkAiConsent(USER));
  assert.deepEqual(gate, { code: "AI_CONSENT_REQUIRED" });
});

test("키가 없으면(Mock AI) 밖으로 안 나가므로 묻지 않는다", async () => {
  await getProfileRepository().update(USER, { aiConsentAt: null });
  assert.equal(await withKey(undefined, () => server.checkAiConsent(USER)), null);
});

test("동의 저장 → 통과, 다시 동의해도 처음 시각 유지 → 철회 → 다시 동의 필요", async () => {
  await getProfileRepository().update(USER, { aiConsentAt: null });
  await withKey("test-key", async () => {
    const first = await server.grantAiConsent(USER);
    assert.ok(!Number.isNaN(Date.parse(first)));
    assert.equal(await server.checkAiConsent(USER), null);
    assert.equal(await server.readAiConsentAt(USER), first);

    assert.equal(await server.grantAiConsent(USER), first);

    await server.revokeAiConsent(USER);
    assert.equal(await server.readAiConsentAt(USER), null);
    assert.deepEqual(await server.checkAiConsent(USER), { code: "AI_CONSENT_REQUIRED" });
  });
});

test("프로필이 없는 회원은 동의 필요로 막고, 동의 저장은 실패를 알린다", async () => {
  await withKey("test-key", async () => {
    assert.deepEqual(await server.checkAiConsent("no-such-user"), { code: "AI_CONSENT_REQUIRED" });
    await assert.rejects(() => server.grantAiConsent("no-such-user"));
  });
});


test("aiConsentGranted: 동의 있으면 true, 없으면 false, 확인 중 오류면 false(보내지 않는 쪽)", async () => {
  const repo = getProfileRepository();
  await withKey("test-key", async () => {
    await repo.update(USER, { aiConsentAt: null });
    assert.equal(await server.aiConsentGranted(USER), false);
    await server.grantAiConsent(USER);
    assert.equal(await server.aiConsentGranted(USER), true);

    // 프로필 읽기가 실패하는 경우 — 저장소의 읽기를 잠시 가짜(던짐)로 바꾼다
    const original = repo.findById;
    repo.findById = async () => {
      throw new Error("db down");
    };
    try {
      assert.equal(await server.aiConsentGranted(USER), false);
    } finally {
      repo.findById = original;
    }
    await repo.update(USER, { aiConsentAt: null });
  });
  // 키가 없으면(Mock AI) 밖으로 안 나가 통과
  await withKey(undefined, async () => assert.equal(await server.aiConsentGranted(USER), true));
});

/*
  외부 AI 로 보내는 서버 액션은 모두 AI 를 부르기 전에 checkAiConsent 를 거쳐야 한다(애플 심사 5.1.2(i)).
  액션 본문에서 동의 확인이 AI 호출보다 앞에 있는지 소스로 확인한다 — 새 AI 액션을 추가할 때 빠뜨리지 않게.
*/
const ROOT = path.resolve(__dirname, "../..");
function read(file: string): string {
  return readFileSync(path.join(ROOT, file), "utf8");
}
function body(file: string, fn: string): string {
  const src = read(file);
  const start = src.indexOf(`export async function ${fn}(`);
  assert.ok(start >= 0, `${fn} 이 ${file} 에 없다`);
  const next = src.indexOf("\nexport ", start + 1);
  return src.slice(start, next < 0 ? undefined : next);
}

/** 동의 필요면 AI 를 부르지 않고 그 값을 그대로 돌려주는 모양: const gate = await checkAiConsent(..); if (gate) return gate; */
const RETURNS_GATE = /const (\w+) = await checkAiConsent\([^)]*\);\s*if \(\1\) return \1;/;

const GATED: { file: string; fn: string; aiCall: string }[] = [
  { file: "features/resume/resume-actions.ts", fn: "reviewResumeAiAction", aiCall: "reviewResumeWithAI(" },
  { file: "features/resume/resume-actions.ts", fn: "rewriteResumeSectionAiAction", aiCall: "rewriteResumeSectionWithAI(" },
  { file: "features/resume/resume-actions.ts", fn: "generateCareerSummaryAiAction", aiCall: "generateCareerSummaryWithAI(" },
  { file: "features/resume/resume-actions.ts", fn: "tailorResumeToJobAiAction", aiCall: "tailorResumeToJobWithAI(" },
  { file: "features/cover-letter/cover-letter-actions.ts", fn: "reviewCoverLetterSectionAiAction", aiCall: "reviewCoverLetterSectionWithAI(" },
  { file: "features/cover-letter/cover-letter-actions.ts", fn: "generateCoverLetterDraftAiAction", aiCall: "generateCoverLetterDraftWithAI(" },
  { file: "features/assessment-ai/ai-assessment-actions.ts", fn: "generateAiFollowupsAction", aiCall: "generateFollowupQuestions(" },
];

for (const g of GATED) {
  test(`${g.fn}: AI 호출 전에 동의 확인, 동의 필요면 그 값을 돌려준다`, () => {
    const b = body(g.file, g.fn);
    const gate = b.match(RETURNS_GATE);
    const call = b.indexOf(g.aiCall);
    assert.ok(gate?.index !== undefined, "checkAiConsent 결과를 받아 if (gate) return gate 로 돌려주지 않는다");
    assert.ok(call >= 0, "AI 호출을 찾지 못했다");
    assert.ok(gate.index < call, "동의 확인이 AI 호출보다 뒤에 있다");
  });
}

test("generateAiFollowupsAction: 동의 확인을 건너뛰는 경우(wantAi 거짓)에는 AI 도 부르지 않는다", () => {
  const b = body("features/assessment-ai/ai-assessment-actions.ts", "generateAiFollowupsAction");
  // 동의 확인과 AI 호출이 같은 조건(wantAi)에 묶여 있어야 한다
  assert.match(b, /if \(wantAi\) \{\s*const (\w+) = await checkAiConsent\([^)]*\);\s*if \(\1\) return \1;\s*\}/);
  assert.match(b, /if \(wantAi && [\s\S]*?\) \{[\s\S]*?generateFollowupQuestions\(/);
});

test("completeAiAssessmentAction: 결과 요약은 동의가 확인될 때만 AI 로, 아니면 기본 요약(null)", () => {
  const b = body("features/assessment-ai/ai-assessment-actions.ts", "completeAiAssessmentAction");
  // 묻지 않고 건너뛰는 분기 — aiConsentGranted(동작은 위 테스트에서 확인)가 참일 때만 writeAiSummary, 아니면 null
  assert.match(
    b,
    /const aiSummary =\s*isAiAvailable\(\) &&[\s\S]*?\(await aiConsentGranted\(user\.id\)\) &&[\s\S]*?\?\s*await writeAiSummary\([\s\S]*?\)\s*:\s*null;/,
  );
  assert.equal(b.split("writeAiSummary(").length - 1, 1, "writeAiSummary 를 다른 곳에서도 부른다");
});

/*
  외부 AI 로 가는 입구(AI 이력서 서비스 · Provider · 직업진단 AI 함수 · Anthropic SDK)를 쓰는 파일이
  동의 확인을 거치는 액션 파일과 그 내부 구현뿐인지 확인한다 — 새 화면 · 액션이 입구를 바로 부르면 여기서 걸린다.
*/
const AI_ASSESSMENT_FUNCS = ["generateFollowupQuestions", "writeAiSummary"];
const ALLOWED_AI_USERS = [
  // 동의를 확인하는 액션
  "features/resume/resume-actions.ts",
  "features/cover-letter/cover-letter-actions.ts",
  "features/assessment-ai/ai-assessment-actions.ts",
  // 입구 자신 · Provider 내부
  "services/ai-resume.service.ts",
  "lib/ai/mock-ai-resume.provider.ts",
  "lib/ai/claude-ai-resume.provider.ts",
  "features/assessment-ai/ai-assessment.server.ts",
].sort();

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.includes(" 2.") || entry.name === "node_modules") continue; // 맥 복사본 제외
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** 값으로 가져오는(타입 전용 아님) 모듈 이름과 가져온 이름들. import · require · import() 모두 */
function valueImports(src: string): { spec: string; names: string }[] {
  const found: { spec: string; names: string }[] = [];
  for (const m of src.matchAll(/^\s*import\s+(?!type\s)([\s\S]*?)\s+from\s+["']([^"']+)["']/gm)) found.push({ spec: m[2], names: m[1] });
  for (const m of src.matchAll(/^\s*import\s+["']([^"']+)["']/gm)) found.push({ spec: m[1], names: "" });
  for (const m of src.matchAll(/(?:require|import)\(\s*["']([^"']+)["']\s*\)/g)) found.push({ spec: m[1], names: "*" });
  return found;
}

function usesExternalAi(src: string): boolean {
  if (/\bgetAIResumeProvider\b/.test(src)) return true;
  return valueImports(src).some(({ spec, names }) => {
    if (/(^|\/)ai-resume\.service$/.test(spec)) return true;
    if (/(^|\/)(claude|mock)-ai-resume\.provider$/.test(spec)) return true;
    if (spec === "@anthropic-ai/sdk" || spec.startsWith("@anthropic-ai/sdk/")) return true;
    if (/(^|\/)ai-assessment\.server$/.test(spec)) return names === "*" || AI_ASSESSMENT_FUNCS.some((f) => new RegExp(`\\b${f}\\b`).test(names));
    return false;
  });
}

test("외부 AI 입구를 쓰는 파일 = 허용 목록(동의 확인 액션 + 입구 내부)", () => {
  const users = sourceFiles(ROOT)
    .filter((f) => usesExternalAi(readFileSync(f, "utf8")))
    .map((f) => path.relative(ROOT, f).split(path.sep).join("/"))
    .sort();
  assert.deepEqual(users, ALLOWED_AI_USERS);
});

test("검사기 자체 확인: 타입 전용 import · 상수만 가져오기는 입구로 보지 않는다", () => {
  assert.equal(usesExternalAi('import type { X } from "@/services/ai-resume.service";'), false);
  assert.equal(usesExternalAi('import { isAiAvailable, AI_FOLLOWUP_COUNT } from "./ai-assessment.server";'), false);
  assert.equal(usesExternalAi('import {\n  isAiAvailable,\n  writeAiSummary,\n} from "./ai-assessment.server";'), true);
  assert.equal(usesExternalAi('import { reviewResumeWithAI } from "@/services/ai-resume.service";'), true);
  assert.equal(usesExternalAi('const m = await import("@/services/ai-resume.service");'), true);
  assert.equal(usesExternalAi('import Anthropic from "@anthropic-ai/sdk";'), true);
});
