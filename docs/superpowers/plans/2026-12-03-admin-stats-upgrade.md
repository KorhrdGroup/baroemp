# 관리자 통계 고도화 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/admin/stats`를 회원 구성(고도화) · 영업(새로) · 이용 패턴(새로) · 서비스별(기존 4탭 묶음) · 엑셀 받기 5개 탭으로 바꾸고, 모든 카드가 "결론 한 줄 + 지난 기간 대비 증감"으로 읽히게 한다.

**Architecture:** DB 함수(SQL, 한국 날짜)가 날것의 숫자를 내고 → `src/services/stats/*`가 화면과 무관한 지표 객체(`src/lib/stats/metrics.ts`)로 바꾸고 → `src/features/admin/stats/ui/*` 부품이 그린다. 판단(증감 · 색 · 표본 부족)과 문장은 순수 함수(`judge.ts` · `sentences.ts`) 한 곳, 기준 숫자는 `thresholds.ts`, 이름표는 `labels.ts`, 탭 · 카드 순서는 `tabs.ts` 한 곳에 둔다.

**Tech Stack:** Next.js 16 (App Router, 서버 컴포넌트), Supabase Postgres (security definer RPC), Tailwind, `node:test` + `tsx` (순수 함수 테스트).

**Spec:** `docs/superpowers/specs/2026-12-03-admin-stats-upgrade-design.md`

## Global Constraints

- 커밋 · 푸시 · 배포 금지 (사용자 CLAUDE.md). 각 Task 끝의 "Commit" 단계는 **"변경 파일 목록 확인"으로 대신**한다. 배포는 사용자가 테스트 후 "배포해줘"라고 할 때만.
- 마이그레이션은 Supabase MCP `apply_migration`(project `hrsqxsvpbydggseroeyz`)로 적용. 다시 실행해도 안전하게(`create or replace`, `if not exists`).
- 모든 DB 함수: `security definer`, `set search_path = public`, `revoke all ... from public, anon, authenticated`, `grant execute ... to service_role`.
- 날짜 경계는 한국 기준: SQL은 `at time zone 'Asia/Seoul'`, TS는 `src/lib/utils/kst-time.ts`(`kstMidnightDaysAgo`, `kstDate`, `DAY_MS`).
- 기존 파일에 prettier 돌리지 않는다(설정과 코드 스타일이 달라 파일 전체가 바뀜). 120자 안팎 스타일 유지.
- 6만 건 넘는 표를 PostgREST로 통째 읽지 않는다(1000행 상한 · 타임아웃).
- 화면 문구는 쉬운 말: 퍼널 → "단계마다 몇 명 남나", 리텐션 → "다시 찾아온 사람", UTM → "어디서 왔나", 리드 등급 → "상담 가능성", 세션 → "한 번 올 때".
- 표본 부족 기준 10명, 대기 경고 24시간, 떠남 14일, 방문 끊김 30분, 재방문 색 50%/30%, 채움률 색 60%/20% — 전부 `thresholds.ts`에서만 정의.
- 통계 화면에는 숫자만. 이름 · 전화번호는 기존 화면(영업 리드 · 회원 관리) 링크로.
- SQL 테스트는 `do $$ ... raise exception 'ROLLBACK_OK %', ...; $$` 로 끝내 되돌린다(MCP `execute_sql`).
- 순수 함수 테스트 실행: `npx tsx --test src/lib/stats/*.test.ts`
- 타입 검사: `npx tsc --noEmit -p . 2>&1 | grep -v "\.next/types/.* 2\.ts"` (출력 없으면 통과). 린트: `npx eslint <files>` (기존 `sales-leads/page.tsx` `<a>` 오류 · `salary.ts` 경고는 원래 있던 것).

---

## File Structure

| 파일 | 책임 |
|---|---|
| `src/lib/stats/metrics.ts` | 지표 객체 타입(화면 ↔ 계산 약속) + `MetricResult` |
| `src/lib/stats/thresholds.ts` | 기준 숫자 전부 |
| `src/lib/stats/labels.ts` | 화면 경로 · 유입 경로 · 퍼널 단계 · 서비스 이름표, `screenLabel()` |
| `src/lib/stats/judge.ts` | `compare()` 증감, 톤(좋음/나쁨/중립), 표본 부족, 비율 색, 문구 포맷 |
| `src/lib/stats/sentences.ts` | 요약 3줄 후보 · 고르기 |
| `src/lib/stats/*.test.ts` | 위 순수 함수 테스트 |
| `src/features/admin/stats/ui/*.tsx` | 화면 부품(지표 객체만 받음) |
| `src/features/admin/stats/tabs.ts` | 탭 · 하위 탭 · 카드 순서 · 옛 주소 호환 |
| `src/features/admin/stats/{members,sales,patterns,services}-tab.tsx` | 탭 조립(데이터 부르고 부품 배치) |
| `src/services/stats/period.ts` | 이번/비교 기간 계산 |
| `src/services/stats/member-overview.service.ts` | 회원 구성 탭 지표 |
| `src/services/stats/sales-stats.service.ts` | 영업 탭 지표 |
| `src/services/stats/usage-patterns.service.ts` | 이용 패턴 탭 지표 |
| `src/services/stats/cert-demand.service.ts` | 자격증 공고 표 갱신 |
| `src/app/api/cron/refresh-stats/route.ts` | 매일 06:00 KST 갱신 크론 |
| `supabase/migrations/0095~0098_*.sql` | DB 함수 · 표 |
| 수정 `src/app/admin/stats/page.tsx` | 탭 구성표로 렌더 |
| 수정 `src/services/sales-leads.service.ts` | 보유 자격 읽기 버그 수정 + `requiredQualifications`/`missingQualifications` 노출 |
| 수정 `src/app/admin/sales-leads/page.tsx` | `?course=` 거르기 |
| 수정 `vercel.json` | 크론 추가 |

---

### Task 1: 지표 타입 · 기준 · 판단 · 문장 (순수 함수)

**Files:**
- Create: `src/lib/stats/metrics.ts`, `src/lib/stats/thresholds.ts`, `src/lib/stats/judge.ts`, `src/lib/stats/sentences.ts`
- Test: `src/lib/stats/judge.test.ts`, `src/lib/stats/sentences.test.ts`

**Interfaces — Produces:**
```ts
// metrics.ts
export type GoodWhen = "up" | "down";
export interface KpiMetric { key: string; label: string; unit: string; current: number; previous: number | null; goodWhen: GoodWhen; format?: "count" | "hours" | "minutes" | "days" | "percent"; note?: string }
export interface FunnelMetric { steps: { label: string; count: number }[] }
export interface CohortMetric { columns: string[]; rows: { label: string; size: number; rates: (number | null)[] }[] }
export interface RankColumn { key: string; label: string; align?: "left" | "right"; emphasis?: boolean }
export interface RankTableMetric { columns: RankColumn[]; rows: Record<string, string | number>[]; link?: { label: string; hrefKey: string } }
export interface HeatmapMetric { xLabels: string[]; yLabels: string[]; cells: number[][] }
export interface ComparisonMetric { aLabel: string; bLabel: string; items: { label: string; a: number; b: number }[]; sampleSize: number }
export interface FillRateMetric { items: { label: string; filled: number; total: number; hint?: string }[] }
export interface DistributionMetric { segments: { label: string; count: number }[]; footnote?: string }
export type MetricResult<T> = { ok: true; data: T } | { ok: false; error: string };
export function ok<T>(data: T): MetricResult<T>; export function fail<T>(error: string): MetricResult<T>;

// judge.ts
export type Tone = "good" | "bad" | "neutral";
export interface Comparison { diff: number; pct: number | null; direction: "up" | "down" | "same"; isNew: boolean }
export function compare(current: number, previous: number | null): Comparison | null;
export function trendTone(c: Comparison | null, goodWhen: GoodWhen): Tone;
export function isSmallSample(n: number): boolean;
export function rateTone(pct: number): Tone | "warn";       // 재방문
export function fillTone(pct: number): Tone | "warn";       // 채움률
export function percentOf(part: number, total: number): number;
export function formatValue(value: number, format?: KpiMetric["format"]): string;
export function formatDelta(c: Comparison | null, unit: string, format?: KpiMetric["format"]): string;

// sentences.ts
export type Severity = "bad" | "opportunity" | "good" | "neutral";
export interface SummaryCandidate { text: string; severity: Severity; magnitude: number; sampleSize?: number; icon?: "up" | "down" | "alert" | "target" | "clock" | "search" | "exit" }
export function pickSummary(candidates: SummaryCandidate[], n?: number): SummaryCandidate[];
```

- [ ] **Step 1: 실패하는 테스트 작성** — `src/lib/stats/judge.test.ts`

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, formatDelta, isSmallSample, rateTone, fillTone, trendTone, formatValue } from "./judge";

test("compare: 증가 · 감소 · 같음 · 새로 생김 · 비교 없음", () => {
  assert.deepEqual(compare(8, 5), { diff: 3, pct: 60, direction: "up", isNew: false });
  assert.deepEqual(compare(5, 7), { diff: -2, pct: -29, direction: "down", isNew: false });
  assert.deepEqual(compare(2, 2), { diff: 0, pct: 0, direction: "same", isNew: false });
  assert.deepEqual(compare(3, 0), { diff: 3, pct: null, direction: "up", isNew: true });
  assert.equal(compare(3, null), null);
});

test("formatDelta: 사람 수와 % 같이", () => {
  assert.equal(formatDelta(compare(8, 5), "명"), "▲ 3명 (60%)");
  assert.equal(formatDelta(compare(5, 7), "명"), "▼ 2명 (29%)");
  assert.equal(formatDelta(compare(3, 0), "명"), "▲ 3명 (새로 생김)");
  assert.equal(formatDelta(compare(2, 2), "건"), "지난 기간과 같음");
  assert.equal(formatDelta(null, "명"), "");
  assert.equal(formatDelta(compare(5, 9), "", "hours"), "▼ 4시간 (44%)");
});

test("trendTone: 줄어야 좋은 지표는 반대로", () => {
  assert.equal(trendTone(compare(8, 5), "up"), "good");
  assert.equal(trendTone(compare(8, 5), "down"), "bad");
  assert.equal(trendTone(compare(2, 2), "up"), "neutral");
  assert.equal(trendTone(null, "up"), "neutral");
});

test("표본 부족 · 비율 색 기준", () => {
  assert.equal(isSmallSample(9), true);
  assert.equal(isSmallSample(10), false);
  assert.equal(rateTone(50), "good"); assert.equal(rateTone(30), "warn"); assert.equal(rateTone(29), "bad");
  assert.equal(fillTone(60), "good"); assert.equal(fillTone(20), "warn"); assert.equal(fillTone(19), "bad");
});

test("formatValue: 시간 단위 바꾸기", () => {
  assert.equal(formatValue(0.5, "hours"), "30분");
  assert.equal(formatValue(5.2, "hours"), "5시간");
  assert.equal(formatValue(50, "hours"), "2.1일");
  assert.equal(formatValue(1234, "count"), "1,234");
  assert.equal(formatValue(6.4, "minutes"), "6분");
  assert.equal(formatValue(2.5, "days"), "2.5일");
  assert.equal(formatValue(33, "percent"), "33%");
});
```

`src/lib/stats/sentences.test.ts`

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickSummary } from "./sentences";

test("나쁨 > 영업 기회 > 좋음 > 그대로, 같은 등급은 크기 순", () => {
  const picked = pickSummary([
    { text: "좋음 작음", severity: "good", magnitude: 10 },
    { text: "나쁨", severity: "bad", magnitude: 5 },
    { text: "기회", severity: "opportunity", magnitude: 3 },
    { text: "좋음 큼", severity: "good", magnitude: 60 },
  ]);
  assert.deepEqual(picked.map((c) => c.text), ["나쁨", "기회", "좋음 큼"]);
});

test("사람이 10명 미만인 후보는 빼되, 다 빠지면 그대로 쓴다", () => {
  const picked = pickSummary([
    { text: "작은 표본", severity: "bad", magnitude: 99, sampleSize: 3 },
    { text: "충분", severity: "good", magnitude: 1, sampleSize: 30 },
  ]);
  assert.deepEqual(picked.map((c) => c.text), ["충분"]);
  const fallback = pickSummary([{ text: "작은 표본", severity: "bad", magnitude: 1, sampleSize: 3 }]);
  assert.deepEqual(fallback.map((c) => c.text), ["작은 표본"]);
});
```

> 표본 부족 후보를 **다 빼면 요약이 비어** 지금(회원 18명) 화면이 휑해진다. 그래서 "충분한 후보가 하나도 없으면 작은 표본도 쓴다"로 정하고, 화면 아래 "아직 사람이 적어 비율이 흔들려요" 안내로 보완한다.
>
> **구현 때 바뀜(12-03):** 처음 규칙(충분한 후보가 있으면 작은 표본은 버림)으로 운영 데이터를 돌려 보니 요약이 1줄만 남았다. 그래서 작은 표본 후보를 **빼지 않고 맨 뒤로 미루는** 규칙으로 바꿨다(충분한 후보 → 작은 표본 순으로 n개).
>
> **그 밖에 구현 때 바뀐 것:** ① Task 10 의 등급 카드는 Task 11 의 `admin_stats_lead_grades` RPC 를 바로 쓴다(임시 `leads` 직접 조회 생략). ② `KpiMetric.missing` 추가 — 셀 것이 없을 때(예: 연락한 상담 0건) "—" 로 보이고 비교하지 않는다. ③ 비율 차이는 `%p`, 1분 미만은 초, 1일 미만은 시간으로 쓴다. ④ 24시간 넘은 상담 대기는 요약 맨 앞(magnitude 1000+건수). ⑤ 0098 에 관리자 계정 · `/admin` 화면 기록 제외, 주소 정리 함수 `stats_norm_path`, 방문 번호 함수 `stats_visit_events` 추가. ⑥ 자격증 공고 수는 이름 끝 " 2급" · " 면허" · 괄호를 뗀 키워드로 찾는다(사회복지사 2급 161 → 2,577건).

- [ ] **Step 2: 실패 확인** — `npx tsx --test src/lib/stats/*.test.ts` → FAIL (모듈 없음)

- [ ] **Step 3: 구현**

`src/lib/stats/thresholds.ts`
```ts
/** 통계 화면 기준 숫자. 바꿀 때는 이 파일만 고친다. */
export const STATS_THRESHOLDS = {
  /** 비율의 바탕이 되는 사람이 이보다 적으면 회색 + "아직 사람이 적어요" */
  smallSample: 10,
  /** 재방문율 색: 이상이면 초록 / 노랑 / 미만 빨강 */
  retentionGood: 50,
  retentionWarn: 30,
  /** 영업 정보 채움률 색 */
  fillGood: 60,
  fillWarn: 20,
  /** 상담이 '새 신청'으로 이 시간 넘게 남으면 빨강 */
  consultationWaitHours: 24,
  /** 이 일수 넘게 안 들어오면 "떠난 사람" */
  inactiveDays: 14,
  /** 활동이 이 분 넘게 끊기면 새 방문 */
  visitGapMinutes: 30,
  /** 가입 주별 재방문 표에 보일 주 수 */
  retentionWeeks: 8,
  /** 자격증 공고 표가 이 일수 넘게 안 바뀌면 "준비 중" */
  certDemandStaleDays: 2,
} as const;
```

`src/lib/stats/metrics.ts` — 위 Interfaces 그대로 + 
```ts
export function ok<T>(data: T): MetricResult<T> { return { ok: true, data }; }
export function fail<T>(error: string): MetricResult<T> { return { ok: false, error }; }
```

`src/lib/stats/judge.ts`
```ts
import type { GoodWhen, KpiMetric } from "./metrics";
import { STATS_THRESHOLDS as T } from "./thresholds";

export type Tone = "good" | "bad" | "neutral";
export interface Comparison { diff: number; pct: number | null; direction: "up" | "down" | "same"; isNew: boolean }

export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export function compare(current: number, previous: number | null): Comparison | null {
  if (previous === null) return null;
  const diff = Math.round((current - previous) * 10) / 10;
  const direction = diff > 0 ? "up" : diff < 0 ? "down" : "same";
  if (previous === 0) return { diff, pct: null, direction, isNew: current > 0 };
  return { diff, pct: Math.round((Math.abs(diff) / previous) * 100) * Math.sign(diff), direction, isNew: false };
}

export function trendTone(c: Comparison | null, goodWhen: GoodWhen): Tone {
  if (!c || c.direction === "same") return "neutral";
  return c.direction === goodWhen ? "good" : "bad";
}

export function isSmallSample(n: number): boolean { return n < T.smallSample; }
export function rateTone(pct: number): Tone | "warn" { return pct >= T.retentionGood ? "good" : pct >= T.retentionWarn ? "warn" : "bad"; }
export function fillTone(pct: number): Tone | "warn" { return pct >= T.fillGood ? "good" : pct >= T.fillWarn ? "warn" : "bad"; }

export function formatValue(value: number, format: KpiMetric["format"] = "count"): string {
  switch (format) {
    case "hours":
      if (value < 1) return `${Math.round(value * 60)}분`;
      if (value < 48) return `${Math.round(value)}시간`;
      return `${(Math.round((value / 24) * 10) / 10).toString()}일`;
    case "minutes": return `${Math.round(value)}분`;
    case "days": return `${Math.round(value * 10) / 10}일`;
    case "percent": return `${Math.round(value)}%`;
    default: return Math.round(value).toLocaleString("ko-KR");
  }
}

export function formatDelta(c: Comparison | null, unit: string, format?: KpiMetric["format"]): string {
  if (!c) return "";
  if (c.direction === "same") return "지난 기간과 같음";
  const arrow = c.direction === "up" ? "▲" : "▼";
  const amount = format && format !== "count" ? formatValue(Math.abs(c.diff), format) : `${formatValue(Math.abs(c.diff))}${unit}`;
  const tail = c.isNew ? "새로 생김" : `${Math.abs(c.pct ?? 0)}%`;
  return `${arrow} ${amount} (${tail})`;
}
```

`src/lib/stats/sentences.ts`
```ts
import { isSmallSample } from "./judge";

export type Severity = "bad" | "opportunity" | "good" | "neutral";
export interface SummaryCandidate { text: string; severity: Severity; magnitude: number; sampleSize?: number; icon?: "up" | "down" | "alert" | "target" | "clock" | "search" | "exit" }

const RANK: Record<Severity, number> = { bad: 0, opportunity: 1, good: 2, neutral: 3 };

/** 요약 3줄. 나쁜 소식 → 영업 기회 → 좋은 소식 순, 같은 등급이면 변화가 큰 것부터. */
export function pickSummary(candidates: SummaryCandidate[], n = 3): SummaryCandidate[] {
  const sorted = [...candidates].sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.magnitude - a.magnitude);
  const solid = sorted.filter((c) => c.sampleSize === undefined || !isSmallSample(c.sampleSize));
  return (solid.length > 0 ? solid : sorted).slice(0, n);
}
```

- [ ] **Step 4: 통과 확인** — `npx tsx --test src/lib/stats/*.test.ts` → 모든 test `ok`
- [ ] **Step 5: 변경 파일 확인** — `git status --porcelain src/lib/stats`

---

### Task 2: 이름표 · 화면 경로 이름

**Files:**
- Create: `src/lib/stats/labels.ts`
- Test: `src/lib/stats/labels.test.ts`

**Interfaces — Produces:**
```ts
export const CHANNEL_LABELS: Record<string, string>;      // instagram → 인스타그램, (direct) → 직접 들어옴
export function channelLabel(source: string | null): string;
export const FUNNEL_STEP_LABELS: Record<string, string>;  // signup → 가입 ...
export const SERVICE_LABELS: Record<string, string>;      // assessment → 직업진단 ...
export const FILL_RATE_LABELS: Record<string, { label: string; hint?: string }>;
export function screenLabel(path: string): string;        // "/jobs/:id" → "공고 상세"
export function pathChainLabel(chain: string): string;    // "/ > /support > /support/result" → "홈 → 지원금찾기 → 지원금 결과"
export const WEEKDAY_LABELS: string[];                    // ["월",...,"일"] (ISO 1..7 순서)
```

- [ ] **Step 1: 실패하는 테스트**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { channelLabel, pathChainLabel, screenLabel } from "./labels";

test("화면 경로 → 한글, 아이디는 묶고 모르는 경로는 첫 단계로", () => {
  assert.equal(screenLabel("/"), "홈");
  assert.equal(screenLabel("/jobs/:id"), "공고 상세");
  assert.equal(screenLabel("/assessment/result/:id"), "진단 결과");
  assert.equal(screenLabel("/resume/:id/edit"), "이력서 쓰기");
  assert.equal(screenLabel("/mypage/points"), "포인트");
  assert.equal(screenLabel("/something/new"), "/something");
});

test("경로 사슬", () => {
  assert.equal(pathChainLabel("/ > /support > /jobs/:id"), "홈 → 지원금찾기 → 공고 상세");
});

test("유입 경로 이름", () => {
  assert.equal(channelLabel(null), "직접 들어옴");
  assert.equal(channelLabel("instagram"), "인스타그램");
  assert.equal(channelLabel("newsletter"), "newsletter");
});
```

- [ ] **Step 2: 실패 확인** — `npx tsx --test src/lib/stats/labels.test.ts` → FAIL
- [ ] **Step 3: 구현** — 정확히 일치하는 표(`SCREEN_EXACT`)를 먼저 보고, 없으면 `:id`가 든 패턴 표, 없으면 첫 단계(`/something`)에서 다시 찾고, 그래도 없으면 첫 단계 그대로.

```ts
const SCREEN_EXACT: Record<string, string> = {
  "/": "홈", "/login": "로그인", "/signup": "회원가입", "/onboarding/profile": "첫 정보 입력",
  "/jobs": "채용공고", "/jobs/:id": "공고 상세",
  "/assessment": "직업진단", "/assessment/:id": "진단 문항", "/assessment/ai": "AI 직업진단", "/assessment/result/:id": "진단 결과",
  "/support": "지원금찾기", "/support/result": "지원금 결과", "/support/:id": "지원금 상세",
  "/resume": "이력서", "/resume/new": "이력서 새로", "/resume/:id/edit": "이력서 쓰기",
  "/cover-letter": "자기소개서", "/cover-letter/:id/edit": "자기소개서 쓰기",
  "/consulting": "취업 상담", "/mypage": "마이페이지", "/mypage/account": "계정", "/mypage/points": "포인트",
};
export function screenLabel(path: string): string {
  if (SCREEN_EXACT[path]) return SCREEN_EXACT[path];
  const first = "/" + (path.split("/")[1] ?? "");
  return SCREEN_EXACT[first] ?? first;
}
export function pathChainLabel(chain: string): string {
  return chain.split(" > ").map((p) => screenLabel(p.trim())).join(" → ");
}
```
(`CHANNEL_LABELS`: instagram 인스타그램, naver 네이버, kakao 카카오, youtube 유튜브, referral 지인 소개, offline 오프라인, google 구글, facebook 페이스북; `channelLabel(null|""|"(direct)")` → "직접 들어옴". `FUNNEL_STEP_LABELS`: signup 가입, assessment_started 진단 시작, assessment_completed 진단 끝까지, result_viewed 결과 확인, consultation 상담 신청. `SERVICE_LABELS`: assessment 직업진단, jobs 채용공고, support 지원금, resume 이력서. `FILL_RATE_LABELS`: training_intent {교육 의향, "진단 끝 필수 2문항을 꼭 보이게"}, age_group {나이대, "가입 때 한 번 더 묻기"}, utm {들어온 경로, "광고 링크에 꼬리표 붙이기"}, marketing {문자 수신 동의}. `WEEKDAY_LABELS` = ["월","화","수","목","금","토","일"].)

> 화면 경로 표는 2026-12-03 `ui_events` 실제 경로(/, /login, /mypage, /jobs, /assessment, /assessment/ai, /consulting, /mypage/points, /resume, /support, /cover-letter …)로 만들었다. 새 화면이 생기면 이 표에 한 줄 추가.

- [ ] **Step 4: 통과 확인** — `npx tsx --test src/lib/stats/*.test.ts`
- [ ] **Step 5: 변경 파일 확인**

---

### Task 3: 화면 부품 (지표 객체만 받음)

**Files (Create, 모두 서버 컴포넌트, `"use client"` 없음):**
- `src/features/admin/stats/ui/tone.ts` — 톤 → Tailwind 클래스 한 곳
- `src/features/admin/stats/ui/summary-box.tsx` — `SummaryBox({ title, items: SummaryCandidate[] })`
- `src/features/admin/stats/ui/kpi-grid.tsx` — `KpiGrid({ items: MetricResult<KpiMetric>[] | KpiMetric[] })`
- `src/features/admin/stats/ui/funnel-bars.tsx` — `FunnelBars({ data: FunnelMetric })` (가장 큰 하락 단계 주황)
- `src/features/admin/stats/ui/cohort-table.tsx` — `CohortTable({ data: CohortMetric })`
- `src/features/admin/stats/ui/rank-table.tsx` — `RankTable({ data: RankTableMetric, empty?: string })`
- `src/features/admin/stats/ui/heatmap-grid.tsx` — `HeatmapGrid({ data: HeatmapMetric, highlightTop?: number })`
- `src/features/admin/stats/ui/comparison-bars.tsx` — `ComparisonBars({ data: ComparisonMetric })`
- `src/features/admin/stats/ui/fill-rate-list.tsx` — `FillRateList({ data: FillRateMetric })`
- `src/features/admin/stats/ui/distribution-bar.tsx` — `DistributionBar({ data: DistributionMetric })`
- `src/features/admin/stats/ui/section.tsx` — `StatSection({ title, caption?, children })`, `MetricBlock({ result, children })`(실패면 `LoadError`), `SmallSampleNote({ n })`, `DetailsFold({ label?, children })`(`<details>` 기반 "자세히 보기")

**Interfaces — Consumes:** Task 1 타입 · 함수, 기존 `StatsCard`, `CardHead`, `EmptyLine`, `Bar`, `percent` (`src/features/admin/stats-primitives.tsx`).

**규칙:**
- 색은 `tone.ts`에서만: `good → text-emerald-600 / bg-emerald-50`, `warn → text-amber-600 / bg-amber-50`, `bad → text-rose-600 / bg-rose-50`, `neutral → text-slate-400`. 막대 파랑은 기존 `SCALE[0]`, 강조(가장 큰 하락 · 떠나는 화면 1위)는 `#ea580c`.
- 화살표 문자(▲▼)를 같이 써서 색만으로 구분하지 않는다.
- 사람이 적으면 부품이 직접 판단하지 않고, 탭이 `SmallSampleNote`를 넣는다.
- `LoadError`는 `src/app/admin/stats/page.tsx`에서 `section.tsx`로 옮겨 export(페이지는 import로 바꿈).

- [ ] **Step 1: `tone.ts` · `section.tsx` 작성** (LoadError 이동 포함)
- [ ] **Step 2: 나머지 부품 작성** — 각 부품은 데이터 0건이면 `EmptyLine`(문구 props로 받음)
- [ ] **Step 3: 타입 검사 · 린트** — `npx tsc ...` 출력 없음, `npx eslint src/features/admin/stats` 0 오류
- [ ] **Step 4: 변경 파일 확인**

---

### Task 4: 탭 구성표 · 서비스별 묶기 · 페이지 정리

**Files:**
- Create: `src/features/admin/stats/tabs.ts`, `src/features/admin/stats/services-tab.tsx`
- Modify: `src/app/admin/stats/page.tsx`
- Test: `src/features/admin/stats/tabs.test.ts`

**Interfaces — Produces:**
```ts
export const STATS_TABS: readonly { key: StatsTabKey; label: string; subtitle: string; usesPeriod: boolean }[];
export type StatsTabKey = "members" | "sales" | "patterns" | "services" | "export";
export const SERVICE_SUBTABS: readonly { key: ServiceSubKey; label: string; subtitle: string; usesPeriod: boolean }[];
export type ServiceSubKey = "assessment" | "jobs" | "support" | "resume";
export function resolveStatsTab(tab?: string, sub?: string): { tab: StatsTabKey; sub: ServiceSubKey };
export const MEMBERS_CARDS: readonly ("summary" | "kpis" | "funnel" | "retention" | "details")[];
export const SALES_CARDS: readonly ("summary" | "opportunities" | "speed" | "grades" | "channels" | "fill")[];
export const PATTERNS_CARDS: readonly ("summary" | "heatmap" | "visits" | "paths" | "converters" | "exits" | "details")[];
```

- [ ] **Step 1: 실패하는 테스트**
```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveStatsTab } from "./tabs";
test("옛 주소(?tab=assessment)는 서비스별 > 직업진단으로", () => {
  assert.deepEqual(resolveStatsTab("assessment"), { tab: "services", sub: "assessment" });
  assert.deepEqual(resolveStatsTab("jobs"), { tab: "services", sub: "jobs" });
  assert.deepEqual(resolveStatsTab("services", "resume"), { tab: "services", sub: "resume" });
  assert.deepEqual(resolveStatsTab("services", "nope"), { tab: "services", sub: "assessment" });
  assert.deepEqual(resolveStatsTab("sales"), { tab: "sales", sub: "assessment" });
  assert.deepEqual(resolveStatsTab(undefined), { tab: "members", sub: "assessment" });
});
```
- [ ] **Step 2: 실패 확인** — `npx tsx --test src/features/admin/stats/tabs.test.ts`
- [ ] **Step 3: 구현**
  - `tabs.ts`: 위 상수 + `resolveStatsTab`. `jobs` 하위 탭은 `usesPeriod: false`(지금처럼 최근 7일 고정).
  - `services-tab.tsx`: 하위 버튼(`?tab=services&sub=…&period=`) + 기존 `AssessmentTab/JobsTab/SupportTab/ResumeTab` 내용을 그대로 옮김(서비스 함수 · 뷰 컴포넌트 그대로 import).
  - `page.tsx`: `TABS` · `parseTab` 지우고 `resolveStatsTab` 사용. 탭 nav는 `STATS_TABS`. 기간 선택은 `usesPeriod`(서비스별이면 하위 탭의 값). 링크에 `sub` 유지. 탭 본문: `members → <MembersTab/>`(Task 6에서 새로 만들기 전까지 기존 MembersTab을 `members-tab.tsx`로 옮겨 둠), `sales → <SalesTab/>`(Task 10 전까지 `EmptyLine` "준비 중"), `patterns`(Task 13 전까지 "준비 중"), `services → <ServicesTab/>`, `export → 기존 ExportTab`.
- [ ] **Step 4: 확인** — 테스트 통과, tsc · eslint, 로컬 `/admin/stats?tab=assessment`가 서비스별 > 직업진단으로 열림(관리자 로그인 필요 → 사용자 확인 항목)
- [ ] **Step 5: 변경 파일 확인**

---

### Task 5: DB — 회원 구성 함수 (0095)

**Files:** Create `supabase/migrations/0095_stats_member_overview.sql`

**Interfaces — Produces (RPC):**
- `admin_stats_overview(p_since timestamptz, p_until timestamptz) returns table (metric text, value bigint)` — metric: `signups`, `assessment_completed`, `consultations`, `active_members`
- `admin_stats_funnel(p_since timestamptz, p_until timestamptz) returns table (step text, step_order int, people bigint)` — 기간 안에 가입한 사람(cohort)이 지금까지 도달한 단계
- `admin_stats_retention(p_weeks int) returns table (week_start date, signups bigint, back_w1 bigint, back_w4 bigint, w1_ready boolean, w4_ready boolean)`

- [ ] **Step 1: SQL 작성**

```sql
-- 0095_stats_member_overview.sql (다시 실행해도 안전)
-- 관리자 > 통계 > 회원 구성: 숫자 카드 · 단계마다 몇 명 남나 · 다시 찾아온 사람.
-- 회원 = profiles.role = 'USER' (관리자 계정 제외). 날짜 경계는 한국 기준.

create or replace function public.admin_stats_overview(p_since timestamptz, p_until timestamptz)
returns table (metric text, value bigint)
language sql stable security definer set search_path = public
as $$
  with users as (select id from public.profiles where role = 'USER')
  select 'signups', count(*) from public.profiles
   where role = 'USER' and created_at >= p_since and created_at < p_until
  union all
  select 'assessment_completed', count(distinct e.user_id) from public.activity_events e join users u on u.id = e.user_id
   where e.event_type in ('assessment_completed', 'assessment_ai_completed') and e.occurred_at >= p_since and e.occurred_at < p_until
  union all
  select 'consultations', count(*) from public.consultation_requests
   where status <> 'spam' and created_at >= p_since and created_at < p_until
  union all
  select 'active_members', count(distinct e.user_id) from public.activity_events e join users u on u.id = e.user_id
   where e.occurred_at >= p_since and e.occurred_at < p_until;
$$;

create or replace function public.admin_stats_funnel(p_since timestamptz, p_until timestamptz)
returns table (step text, step_order int, people bigint)
language sql stable security definer set search_path = public
as $$
  with cohort as (
    select id from public.profiles where role = 'USER' and created_at >= p_since and created_at < p_until
  ),
  reached as (
    select e.user_id,
      bool_or(e.event_type in ('assessment_started', 'assessment_ai_started')) as started,
      bool_or(e.event_type in ('assessment_completed', 'assessment_ai_completed')) as completed,
      bool_or(e.event_type = 'assessment_result_viewed') as viewed
    from public.activity_events e join cohort c on c.id = e.user_id
    group by e.user_id
  ),
  consulted as (
    select distinct r.user_id from public.consultation_requests r join cohort c on c.id = r.user_id where r.status <> 'spam'
  )
  select 'signup', 1, (select count(*) from cohort)
  union all select 'assessment_started', 2, count(*) filter (where started or completed) from reached
  union all select 'assessment_completed', 3, count(*) filter (where completed) from reached
  union all select 'result_viewed', 4, count(*) filter (where viewed) from reached
  union all select 'consultation', 5, (select count(*) from consulted);
$$;

create or replace function public.admin_stats_retention(p_weeks int)
returns table (week_start date, signups bigint, back_w1 bigint, back_w4 bigint, w1_ready boolean, w4_ready boolean)
language sql stable security definer set search_path = public
as $$
  with members as (
    select p.id, p.created_at,
      date_trunc('week', p.created_at at time zone 'Asia/Seoul')::date as wk
    from public.profiles p
    where p.role = 'USER'
      and p.created_at >= ((date_trunc('week', now() at time zone 'Asia/Seoul') - make_interval(weeks => greatest(p_weeks, 1) - 1)) at time zone 'Asia/Seoul')
  ),
  back as (
    select m.id,
      exists (select 1 from public.activity_events e where e.user_id = m.id
              and e.occurred_at >= m.created_at + interval '1 day' and e.occurred_at < m.created_at + interval '8 days') as w1,
      exists (select 1 from public.activity_events e where e.user_id = m.id
              and e.occurred_at >= m.created_at + interval '22 days' and e.occurred_at < m.created_at + interval '29 days') as w4
    from members m
  )
  select m.wk, count(*), count(*) filter (where b.w1), count(*) filter (where b.w4),
    now() >= ((m.wk + 7 + 8)::timestamp at time zone 'Asia/Seoul'),
    now() >= ((m.wk + 7 + 29)::timestamp at time zone 'Asia/Seoul')
  from members m join back b on b.id = m.id
  group by m.wk order by m.wk;
$$;

revoke all on function public.admin_stats_overview(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_stats_funnel(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_stats_retention(int) from public, anon, authenticated;
grant execute on function public.admin_stats_overview(timestamptz, timestamptz) to service_role;
grant execute on function public.admin_stats_funnel(timestamptz, timestamptz) to service_role;
grant execute on function public.admin_stats_retention(int) to service_role;
```

> `w1_ready`: 그 주 마지막 가입자도 1주 뒤(8일)가 지나야 확정 → 주 시작 + 7일 + 8일. `w4_ready`도 같은 방식(+29일).

- [ ] **Step 2: 적용** — MCP `apply_migration` name `0095_stats_member_overview`
- [ ] **Step 3: SQL 테스트 (되돌림)** — 가짜 회원 2명(어제 가입) + 그중 1명 진단 시작 · 완료 · 결과 확인 · 상담, 1명은 가입 2일 뒤 활동:

```sql
do $$
declare u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); r record; s text := '';
begin
  insert into auth.users (id, email, instance_id, aud, role) values
    (u1, u1 || '@t.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
    (u2, u2 || '@t.invalid', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
  insert into public.profiles (id, name, role, created_at) values (u1, 't1', 'USER', now() - interval '3 days'), (u2, 't2', 'USER', now() - interval '3 days')
    on conflict (id) do update set role = 'USER', created_at = excluded.created_at;
  insert into public.activity_events (user_id, event_type, occurred_at) values
    (u1, 'assessment_started', now() - interval '2 days'), (u1, 'assessment_completed', now() - interval '2 days'),
    (u1, 'assessment_result_viewed', now() - interval '2 days'), (u2, 'job_detail_viewed', now() - interval '1 day');
  insert into public.consultation_requests (user_id, name, phone, channel, topic, status) values (u1, 't', '01000000000', 'phone', 't', 'new');
  for r in select * from public.admin_stats_funnel(now() - interval '7 days', now()) loop s := s || r.step || '=' || r.people || ' '; end loop;
  raise exception 'ROLLBACK_OK %', s;
end $$;
```
Expected: 오류 메시지에 `signup>=2`, `assessment_started>=1`, `consultation>=1` (실제 회원이 더해져 숫자는 더 클 수 있으니 테스트 전 기준값을 같은 함수로 먼저 조회해 차이가 2·1·1·1·1인지 본다). `profiles`에 트리거로 행이 먼저 생기는 경우를 위해 `on conflict` 사용. `consultation_requests`의 필수 칸 · `channel` 허용값은 0091을 보고 맞춘다.

- [ ] **Step 4: 실제 데이터로 한 번 조회** — `select * from admin_stats_funnel(now() - interval '60 days', now());` 가입 11 → 진단 시작 8 근처(2026-12-03 기준)인지 대조
- [ ] **Step 5: 변경 파일 확인**

---

### Task 6: 회원 구성 탭 (서비스 + 화면)

**Files:**
- Create: `src/services/stats/period.ts`, `src/services/stats/member-overview.service.ts`, `src/features/admin/stats/members-tab.tsx`
- Test: `src/services/stats/period.test.ts`

**Interfaces:**
- Consumes: Task 1~5.
- Produces:
```ts
// period.ts
export interface StatsPeriod { days: number; since: Date; until: Date; prevSince: Date; prevUntil: Date }
export function statsPeriod(days: number, now?: Date): StatsPeriod; // since = kst 자정 (days-1)일 전, until = now, prev = 같은 길이 바로 앞
// member-overview.service.ts
export interface MemberOverview { kpis: MetricResult<KpiMetric[]>; funnel: MetricResult<FunnelMetric>; retention: MetricResult<CohortMetric>; summary: SummaryCandidate[]; cohortSize: number }
export async function getMemberOverview(days: number): Promise<MemberOverview>;
```

- [ ] **Step 1: 실패하는 테스트 (`period.test.ts`)**
```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { statsPeriod } from "./period";
test("30일: 한국 자정부터, 비교 기간은 바로 앞 같은 길이", () => {
  const now = new Date("2026-12-03T03:00:00Z"); // 한국 12:00
  const p = statsPeriod(30, now);
  assert.equal(p.since.toISOString(), "2026-11-03T15:00:00.000Z"); // 한국 11-04 00:00
  assert.equal(p.until.toISOString(), now.toISOString());
  assert.equal(p.prevUntil.toISOString(), p.since.toISOString());
  assert.equal(p.prevSince.getTime(), p.since.getTime() - (now.getTime() - p.since.getTime()));
});
```
> `kstMidnightDaysAgo`는 `Date.now()`를 쓰므로 `period.ts`는 `now`를 받아 같은 계산을 직접 한다: `new Date(`${kstDate(new Date(now.getTime() - (days - 1) * DAY_MS).toISOString())}T00:00:00+09:00`)`.

- [ ] **Step 2: 실패 확인 → Step 3: 구현**
  - 서비스: `admin_stats_overview`를 이번/비교 기간으로 2번, `admin_stats_funnel`(이번), `admin_stats_retention(STATS_THRESHOLDS.retentionWeeks)`를 `Promise.all`. 실패한 것만 `fail()`.
  - KPI 4개: 새로 가입(명, up) · 진단 끝까지 한 사람(명, up) · 상담 신청(건, up) · 활동한 회원(명, up).
  - 퍼널 단계 이름은 `FUNNEL_STEP_LABELS`.
  - 재방문: 행 label = `M월 N주`(주 시작일의 월 · 그 달 몇째 주), rates = `[w1_ready ? percentOf(back_w1, signups) : null, w4_ready ? ... : null]`, columns `["1주 뒤", "4주 뒤"]`.
  - 요약 후보: KPI마다 `compare` 결과로 (나빠짐 → bad, 좋아짐 → good, magnitude = |pct| 또는 diff), 퍼널의 가장 큰 하락 단계 → bad("결과를 본 6명 중 상담 신청은 2명뿐이에요. 가장 많이 빠지는 단계예요."), sampleSize = 해당 단계 앞 인원.
  - `members-tab.tsx`: `MEMBERS_CARDS` 순서대로 SummaryBox · KpiGrid · StatSection(FunnelBars) · StatSection(CohortTable) · DetailsFold(기존 추이 차트 · `MemberCompositionView` · `WithdrawBlock`). `cohortSize < 10`이면 퍼널 아래 `SmallSampleNote`.
- [ ] **Step 4: 확인** — 테스트 · tsc · eslint. 로컬 화면은 관리자 로그인 필요 → 사용자 확인 항목에 기록
- [ ] **Step 5: 변경 파일 확인**

---

### Task 7: 영업 리드 보유 자격 버그 수정 + 자격 정보 노출 + `?course=` 거르기

**Files:**
- Modify: `src/services/sales-leads.service.ts` (보유 자격 조회, `SalesLeadRow`에 `requiredQualifications: string[]`, `missingQualifications: string[]` 추가)
- Modify: `src/app/admin/sales-leads/page.tsx` (`searchParams.course` → `missingQualifications`에 그 이름이 있는 행만, 제목 옆 "요양보호사 대상만 보는 중 · 전체 보기" 링크)

- [ ] **Step 1: 버그 재현** — MCP `execute_sql`: `select count(*) from user_qualifications;` 와 PostgREST 조회 `user_qualifications?select=user_id,name`가 `column user_qualifications.name does not exist`로 실패함을 확인(서비스는 에러를 무시해 보유 자격이 늘 비어 있었음).
- [ ] **Step 2: 수정** — 조회를 `admin.from("user_qualifications").select("user_id, qualifications(name)")`로 바꾸고 `q.qualifications?.name`을 모은다(관계가 배열로 올 수도 있으니 `Array.isArray`로 둘 다 처리). 에러가 나면 `console.error("[sales-leads] 보유 자격 조회 실패", error)` 후 빈 목록(지금과 같은 동작이되 로그는 남김).
- [ ] **Step 3: 노출** — 행에 `requiredQualifications: requiredQuals`, `missingQualifications: missingQuals` 추가. 기존 `proposedCourse`는 그대로(`missingQuals[0]`).
- [ ] **Step 4: 거르기** — `page.tsx`가 `searchParams: Promise<{ course?: string }>`를 받아 거른다. `course`는 표시 전에 `decodeURIComponent` 없이 그대로 비교(Next가 디코드해 줌), 화면 출력은 React가 이스케이프.
- [ ] **Step 5: 확인** — tsc · eslint, `execute_sql`로 보유 자격이 있는 회원이 있으면 그 회원의 `missingQualifications`에서 빠지는지(없으면 "보유 자격 기록 0건이라 동작 확인은 데이터 생긴 뒤"로 기록)
- [ ] **Step 6: 변경 파일 확인**

---

### Task 8: DB — 영업 함수 · 자격증 공고 표 (0096)

**Files:** Create `supabase/migrations/0096_stats_sales.sql`

**Interfaces — Produces:**
- 칸: `consultation_requests.first_handled_at timestamptz` + 트리거 `consultation_first_handled`(before update: `old.status = 'new' and new.status <> 'new' and old.first_handled_at is null` → `now()`)
- 표: `cert_demand_daily (name text primary key, open_jobs int not null, avg_monthly_salary int, refreshed_at timestamptz not null default now())` (RLS on, service_role만)
- `refresh_cert_demand() returns int` — 갱신한 자격 수. 함수 속성 `set statement_timeout = '120s'`
- `admin_stats_consultation_speed(p_since timestamptz, p_until timestamptz) returns table (handled bigint, median_hours numeric, waiting_over bigint)` — `waiting_over`는 `p_wait_hours` 인자로: 시그니처 `(p_since, p_until, p_wait_hours int)`
- `admin_stats_lead_grades()`는 Task 11(0097)에서
- `admin_stats_channel_funnel(p_since timestamptz, p_until timestamptz) returns table (channel text, visitors bigint, signups bigint, completed bigint, consultations bigint)`
- `admin_stats_fill_rates(p_since timestamptz, p_until timestamptz) returns table (item text, filled bigint, total bigint)` — item: training_intent, age_group, utm, marketing

- [ ] **Step 1: SQL 작성**

```sql
-- 0096_stats_sales.sql (다시 실행해도 안전)
-- 관리자 > 통계 > 영업. 상담 처리 속도 · 어디서 왔나 · 영업 정보 채움률 · 자격증별 공고 표.

alter table public.consultation_requests add column if not exists first_handled_at timestamptz;
-- 트리거보다 먼저: 이미 처리된 건은 마지막 처리 시각으로 채워 둔다(처음 시각은 남아 있지 않음).
update public.consultation_requests set first_handled_at = handled_at
 where first_handled_at is null and status <> 'new' and handled_at is not null;

create or replace function public.consultation_set_first_handled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'new' and new.status <> 'new' and old.first_handled_at is null then
    new.first_handled_at := now();
  end if;
  return new;
end $$;
drop trigger if exists consultation_first_handled on public.consultation_requests;
create trigger consultation_first_handled before update of status on public.consultation_requests
  for each row execute function public.consultation_set_first_handled();
revoke all on function public.consultation_set_first_handled() from public, anon, authenticated;

create table if not exists public.cert_demand_daily (
  name text primary key,
  open_jobs int not null,
  avg_monthly_salary int,
  refreshed_at timestamptz not null default now()
);
alter table public.cert_demand_daily enable row level security;
revoke all on table public.cert_demand_daily from public, anon, authenticated;
grant all on table public.cert_demand_daily to service_role;

/* 직업 필요 자격(17종 안팎)마다 진행중 공고 수와 평균 월급. 하루 한 번 크론이 부른다. */
create or replace function public.refresh_cert_demand()
returns int language plpgsql security definer set search_path = public set statement_timeout = '120s' as $$
declare n int;
begin
  with quals as (
    select distinct trim(replace(q, '(우대)', '')) as name
    from public.occupations o, jsonb_array_elements_text(coalesce(o.required_qualifications, '[]'::jsonb)) q
    where o.status = 'published'
  ),
  open_jobs as (
    select title, coalesce(qualification_requirements::text, '') as q, salary_type, salary_min
    from public.jobs where is_active and (apply_deadline is null or apply_deadline >= now())
  ),
  counted as (
    select qs.name, count(j.*)::int as open_jobs,
      round(avg(j.salary_min) filter (where j.salary_type = 'monthly' and j.salary_min between 1000000 and 10000000))::int as avg_monthly_salary
    from quals qs left join open_jobs j on (j.q ilike '%' || qs.name || '%' or j.title ilike '%' || qs.name || '%')
    where qs.name <> ''
    group by qs.name
  )
  insert into public.cert_demand_daily as d (name, open_jobs, avg_monthly_salary, refreshed_at)
  select name, open_jobs, avg_monthly_salary, now() from counted
  on conflict (name) do update set open_jobs = excluded.open_jobs, avg_monthly_salary = excluded.avg_monthly_salary, refreshed_at = now();
  get diagnostics n = row_count;
  delete from public.cert_demand_daily where refreshed_at < now() - interval '1 minute';
  return n;
end $$;

create or replace function public.admin_stats_consultation_speed(p_since timestamptz, p_until timestamptz, p_wait_hours int)
returns table (handled bigint, median_hours numeric, waiting_over bigint)
language sql stable security definer set search_path = public as $$
  select
    count(*) filter (where first_handled_at is not null),
    round((percentile_cont(0.5) within group (order by extract(epoch from first_handled_at - created_at) / 3600.0)
           filter (where first_handled_at is not null))::numeric, 1),
    (select count(*) from public.consultation_requests
      where status = 'new' and created_at < now() - make_interval(hours => p_wait_hours))
  from public.consultation_requests
  where status <> 'spam' and created_at >= p_since and created_at < p_until;
$$;

/* 사람마다 기간 안 첫 기록의 utm_source 를 "처음 들어온 경로"로 본다. 회원은 회원 아이디로, 비회원은 익명 아이디로 센다. */
create or replace function public.admin_stats_channel_funnel(p_since timestamptz, p_until timestamptz)
returns table (channel text, visitors bigint, signups bigint, completed bigint, consultations bigint)
language sql stable security definer set search_path = public as $$
  with ev as (
    select coalesce(e.user_id::text, e.anonymous_id) as person, e.user_id, e.utm_source, e.event_type, e.occurred_at
    from public.activity_events e
    where e.occurred_at >= p_since and e.occurred_at < p_until and coalesce(e.user_id::text, e.anonymous_id) is not null
  ),
  first_touch as (
    select distinct on (person) person, coalesce(nullif(utm_source, ''), '(direct)') as channel
    from ev order by person, occurred_at
  ),
  per_person as (
    select f.channel, f.person,
      bool_or(ev.event_type = 'signup_completed') as signed,
      bool_or(ev.event_type in ('assessment_completed', 'assessment_ai_completed')) as done,
      max(ev.user_id::text) as uid
    from first_touch f join ev on ev.person = f.person group by f.channel, f.person
  )
  select p.channel, count(*), count(*) filter (where p.signed), count(*) filter (where p.done),
    count(*) filter (where p.uid is not null and exists (
      select 1 from public.consultation_requests r where r.user_id::text = p.uid and r.status <> 'spam'
        and r.created_at >= p_since and r.created_at < p_until))
  from per_person p group by p.channel order by 2 desc;
$$;

create or replace function public.admin_stats_fill_rates(p_since timestamptz, p_until timestamptz)
returns table (item text, filled bigint, total bigint)
language sql stable security definer set search_path = public as $$
  with m as (
    select p.id, p.marketing_consent, c.training_intent, c.age_group
    from public.profiles p left join public.career_profiles c on c.user_id = p.id where p.role = 'USER'
  ),
  v as (
    select coalesce(user_id::text, anonymous_id) as person, bool_or(coalesce(utm_source, '') <> '') as tagged
    from public.activity_events where occurred_at >= p_since and occurred_at < p_until
      and coalesce(user_id::text, anonymous_id) is not null
    group by 1
  )
  select 'training_intent', count(*) filter (where training_intent is not null), count(*) from m
  union all select 'age_group', count(*) filter (where age_group is not null), count(*) from m
  union all select 'utm', count(*) filter (where tagged), count(*) from v
  union all select 'marketing', count(*) filter (where marketing_consent), count(*) from m;
$$;

revoke all on function public.refresh_cert_demand() from public, anon, authenticated;
revoke all on function public.admin_stats_consultation_speed(timestamptz, timestamptz, int) from public, anon, authenticated;
revoke all on function public.admin_stats_channel_funnel(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_stats_fill_rates(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.refresh_cert_demand() to service_role;
grant execute on function public.admin_stats_consultation_speed(timestamptz, timestamptz, int) to service_role;
grant execute on function public.admin_stats_channel_funnel(timestamptz, timestamptz) to service_role;
grant execute on function public.admin_stats_fill_rates(timestamptz, timestamptz) to service_role;
```

- [ ] **Step 2: 적용** — `apply_migration` `0096_stats_sales`
- [ ] **Step 3: 갱신 실행 · 시간 측정** — `select public.refresh_cert_demand();` 후 `select * from cert_demand_daily order by open_jobs desc;` 요양보호사 15,000건 안팎 · 평균 230만 원 안팎인지(2026-12-03 조사값과 대조). 120초 넘으면 공고 표에 `pg_trgm` 색인 검토(이번 범위 밖, 보고만)
- [ ] **Step 4: SQL 테스트(되돌림)** — 가짜 상담 1건을 넣고 `status`를 `new → contacted → done`으로 바꿔 `first_handled_at`이 첫 변경 시각에서 안 바뀌는지, `admin_stats_consultation_speed`의 `handled`가 1 늘었는지 확인 후 `raise exception 'ROLLBACK_OK'`
- [ ] **Step 5: 실제 조회** — 채움률이 교육 의향 1/20 근처, 경로가 `(direct)` 하나인지
- [ ] **Step 6: 변경 파일 확인**

---

### Task 9: 자격증 공고 표 갱신 크론

**Files:**
- Create: `src/services/stats/cert-demand.service.ts`, `src/app/api/cron/refresh-stats/route.ts`
- Modify: `vercel.json` (crons에 `{ "path": "/api/cron/refresh-stats", "schedule": "0 21 * * *" }` — 06:00 KST, 공고 동기화(18:00 · 19:30 · 20:00 UTC) 뒤)

**Interfaces — Produces:**
```ts
export async function refreshCertDemand(): Promise<{ ok: boolean; updated: number; error?: string }>;
export interface CertDemandRow { name: string; openJobs: number; avgMonthlySalary: number | null; refreshedAt: string }
export async function getCertDemand(): Promise<MetricResult<{ rows: CertDemandRow[]; stale: boolean }>>; // stale = 비었거나 certDemandStaleDays 넘음
```

- [ ] **Step 1: 라우트** — 기존 `sync-jobs` 라우트와 같은 `CRON_SECRET` Bearer 검사 → 401. 통과하면 `await refreshCertDemand()` 후 `Response.json(result, { status: result.ok ? 200 : 500 })`. (120초 함수라 `export const maxDuration = 300`)
- [ ] **Step 2: 서비스** — `createAdminSupabaseClient()`로 `rpc("refresh_cert_demand")`, 실패 시 `notifyOps`는 쓰지 않고 `console.error`만(부가 기능).
- [ ] **Step 3: 확인** — tsc · eslint. 로컬에서 `curl -s -H "authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/refresh-stats` → `{"ok":true,"updated":17}`(시크릿은 `.env.local`에서 셸 변수로만 읽고 출력하지 않는다), 시크릿 없이 → 401
- [ ] **Step 4: 변경 파일 확인**

---

### Task 10: 영업 탭 (서비스 + 화면, 등급 카드 제외)

**Files:**
- Create: `src/services/stats/sales-stats.service.ts`, `src/features/admin/stats/sales-tab.tsx`
- Test: `src/services/stats/sales-opportunities.test.ts`

**Interfaces — Produces:**
```ts
export interface OpportunityInput { requiredQualifications: string[]; missingQualifications: string[] }
export function buildOpportunities(leads: OpportunityInput[], demand: CertDemandRow[] | null): RankTableMetric; // 순수 함수
export interface SalesStats { summary: SummaryCandidate[]; opportunities: MetricResult<RankTableMetric>; speed: MetricResult<KpiMetric[]>; channels: MetricResult<RankTableMetric>; fill: MetricResult<FillRateMetric>; grades: MetricResult<DistributionMetric> }
export async function getSalesStats(days: number): Promise<SalesStats>;
```

- [ ] **Step 1: 실패하는 테스트 (`buildOpportunities`)**
```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOpportunities } from "./sales-opportunities";
test("관심 회원 · 영업 대상 · 공고 수, 영업 대상 많은 순", () => {
  const t = buildOpportunities(
    [
      { requiredQualifications: ["요양보호사"], missingQualifications: ["요양보호사"] },
      { requiredQualifications: ["요양보호사"], missingQualifications: [] },
      { requiredQualifications: ["사회복지사 2급"], missingQualifications: ["사회복지사 2급"] },
      { requiredQualifications: [], missingQualifications: [] },
    ],
    [{ name: "요양보호사", openJobs: 15574, avgMonthlySalary: 2300447, refreshedAt: "" }],
  );
  assert.deepEqual(t.rows.map((r) => [r.name, r.interested, r.targets, r.openJobs]), [
    ["요양보호사", 2, 1, "15,574건"],
    ["사회복지사 2급", 1, 1, "준비 중"],
  ]);
  assert.equal(t.rows[0].salary, "230만 원");
  assert.equal(t.rows[0].href, "/admin/sales-leads?course=" + encodeURIComponent("요양보호사"));
});
```
> 같은 영업 대상 수면 관심 회원 많은 순. `buildOpportunities`는 `src/services/stats/sales-opportunities.ts`에 둔다(서비스 파일은 `server-only` DB 코드라 테스트에서 import하지 않게 분리). 공고 표에 없는 자격은 "준비 중".

- [ ] **Step 2: 실패 확인 → Step 3: 구현**
  - `getSalesStats`: `getSalesLeads(1000)`(Task 7 결과) → `buildOpportunities`, `getCertDemand()`, `admin_stats_consultation_speed`(이번/비교 2번, `STATS_THRESHOLDS.consultationWaitHours`), `admin_stats_channel_funnel`, `admin_stats_fill_rates`, 등급은 Task 11 전까지 `fail("등급 기록은 다음 단계에서 연결됩니다")` 대신 **현재 등급 분포만**(`leads` 표 `grade`별 count, `select grade` + `count: exact`는 등급 4개라 `admin` 쿼리 4번 대신 `rpc` 없이 `from("leads").select("grade")` — 리드는 회원 수만큼이라 1000건 상한 안. 회원이 1000명을 넘기 전에 Task 11의 RPC로 바뀜).
  - speed KPI 2개: "신청부터 연락까지"(hours, goodWhen down, previous = 비교 기간 중앙값), "하루 넘게 대기"(건, goodWhen down, previous null).
  - channels RankTable: 열 = 경로 · 방문 · 가입 · 진단 끝 · 상담, 값 옆 %는 부품이 아닌 서비스에서 문자열로 만들어 넣음("11명 · 61%").
  - fill: `FILL_RATE_LABELS`로 이름 · 할 일.
  - 요약 후보: 영업 대상 1위 자격(opportunity, magnitude = 대상 수), 24시간 넘은 대기(bad, magnitude = 건수×10), 채움률 20% 미만 항목(bad, magnitude = 100 - %), 처리 시간 좋아짐/나빠짐.
  - `sales-tab.tsx`: `SALES_CARDS` 순서. 자격증 표 아래 공고 표가 stale이면 "공고 수는 매일 새벽 6시에 다시 셉니다" 안내.
- [ ] **Step 4: 확인** — 테스트 · tsc · eslint
- [ ] **Step 5: 변경 파일 확인**

---

### Task 11: 상담 가능성 등급 기록 (0097) + 등급 카드

**Files:**
- Create: `supabase/migrations/0097_lead_grade_history.sql`
- Modify: `src/services/stats/sales-stats.service.ts` (grades를 RPC로)

**Interfaces — Produces:**
- 표 `lead_grade_history (id bigint generated always as identity primary key, lead_id uuid not null, user_id uuid, from_grade text, to_grade text not null, changed_at timestamptz not null default now())` + 색인 `(changed_at desc)`
- 트리거 `leads_grade_history` after insert or update of grade on `leads` (insert: from null; update: `old.grade is distinct from new.grade`)
- `admin_stats_lead_grades(p_since timestamptz, p_until timestamptz) returns table (grade text, current_count bigint, moved_up bigint, moved_down bigint)` — 등급 순서 A>B>C>D, 위로 = `to_grade < from_grade`(문자 비교), 이동 수는 `to_grade` 기준 행에 담는다.

- [ ] **Step 1: SQL 작성 · 적용** (RLS on, service_role만, 함수 권한 규칙 동일)
- [ ] **Step 2: SQL 테스트(되돌림)** — 가짜 lead insert(B) → update A → update A(변화 없음) → `lead_grade_history` 2행(null→B, B→A), `moved_up` 합 1
- [ ] **Step 3: 서비스 연결** — DistributionMetric segments = A~D 현재 수(라벨 "A 높음" 등), footnote = "이번 기간 올라간 사람 N명 · 내려간 사람 M명"(기록이 0건이면 "등급이 바뀔 때부터 기록이 쌓여요")
- [ ] **Step 4: 확인 · 변경 파일 확인**

---

### Task 12: DB — 이용 패턴 함수 (0098)

**Files:** Create `supabase/migrations/0098_stats_usage_patterns.sql`

**Interfaces — Produces (모두 `(p_since, p_until)` 받음, 사람 = `coalesce(user_id::text, anonymous_id)`):**
- `admin_stats_usage_heatmap(p_since, p_until) returns table (dow int, hour int, people bigint)` — `activity_events` ∪ `ui_events`, `extract(isodow / hour from occurred_at at time zone 'Asia/Seoul')`
- `admin_stats_visit_summary(p_since, p_until, p_gap_minutes int) returns table (visits bigint, median_minutes numeric, median_screens numeric, app_share numeric, median_gap_days numeric)` — 30분 규칙 방문 묶기: `lag(occurred_at) over (partition by person order by occurred_at)`로 끊김 표시 → 누적 합으로 방문 번호. app_share = 방문의 첫 기록 source가 app_* 인 비율(%). gap = 같은 사람의 방문 시작 간격 중앙값(일).
- `admin_stats_top_paths(p_since, p_until, p_gap_minutes int, p_limit int) returns table (path_chain text, visits bigint)` — `ui_events` `screen_viewed`만, 경로 정규화 `regexp_replace(regexp_replace(path, '[0-9a-fA-F-]{36}', ':id', 'g'), '/[0-9]+(/|$)', '/:id\1', 'g')`, `curl-test` 같은 시험 경로는 `path !~ '^/curl-test'`로 뺀다, 방문별 처음 3개(연속 같은 화면은 하나로)를 `' > '`로 잇는다.
- `admin_stats_converter_behavior(p_since, p_until) returns table (grp text, members bigint, active_days numeric, job_views numeric, result_views numeric, support_views numeric, bookmarks numeric)` — grp `converted`(기간 안 상담 신청 회원, 첫 신청 전 기록만) / `others`(기간 안 활동한 다른 회원). 이벤트: job_detail_viewed, assessment_result_viewed, support_viewed + support_match_viewed, job_bookmarked.
- `admin_stats_exit_screens(p_inactive_days int, p_limit int) returns table (screen text, people bigint, total bigint)` — 회원(USER) 중 마지막 기록이 `now() - p_inactive_days`보다 오래된 사람의 마지막 `screen_viewed` 경로(정규화). total = 그런 회원 중 화면 기록이 있는 사람 수.
- `admin_stats_age_service(p_since, p_until) returns table (age_group text, service text, people bigint, members bigint)` — service: `assessment%`→assessment, `job%`→jobs, `support%`→support, `resume%`·`cover_letter%`→resume. members = 그 연령대 활동 회원 수.

- [ ] **Step 1: SQL 작성** — 위 정의대로. 방문 묶기 CTE를 함수마다 반복하지 않도록 내부 함수 `stats_visits(p_since, p_until, p_gap_minutes)`(returns table person, visit_no, started_at, ended_at, screens, first_source) 하나를 만들어 `visit_summary`와 `top_paths`가 같이 쓴다(내부 함수도 권한 회수, service_role만).
- [ ] **Step 2: 적용**
- [ ] **Step 3: SQL 테스트(되돌림)** — 가짜 익명 사람 1명에 `ui_events` 4건: 10:00 `/`, 10:05 `/support`, 10:10 `/jobs/<uuid>`, 11:00 `/`(50분 끊김 → 방문 2개). 기대: 그 사람 방문 2, 첫 방문 사슬 `/ > /support > /jobs/:id`.
- [ ] **Step 4: 실제 조회 · 시간** — 각 함수 60일 조회가 1초 안인지(`explain analyze` 대신 `select clock_timestamp()` 앞뒤). 느리면 `ui_events_time_idx` · `activity_events` 시간 색인 사용 여부만 확인하고 보고.
- [ ] **Step 5: 변경 파일 확인**

---

### Task 13: 이용 패턴 탭 (서비스 + 화면)

**Files:**
- Create: `src/services/stats/usage-patterns.service.ts`, `src/features/admin/stats/patterns-tab.tsx`
- Test: `src/services/stats/heatmap.test.ts` (`toHeatmap` 순수 함수 → `src/services/stats/heatmap.ts`)

**Interfaces — Produces:**
```ts
export function toHeatmap(rows: { dow: number; hour: number; people: number }[], hours?: number[]): HeatmapMetric & { top: { dow: number; hour: number; people: number }[] };
export interface UsagePatterns { summary: SummaryCandidate[]; heatmap: MetricResult<HeatmapMetric & { top: ... }>; visits: MetricResult<KpiMetric[]>; paths: MetricResult<RankTableMetric>; converters: MetricResult<ComparisonMetric>; exits: MetricResult<RankTableMetric & { total: number }>; ageService: MetricResult<RankTableMetric> }
export async function getUsagePatterns(days: number): Promise<UsagePatterns>;
```

- [ ] **Step 1: 실패하는 테스트**
```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { toHeatmap } from "./heatmap";
test("요일(월~일) × 시간 칸, 빈 칸은 0, 상위 3칸", () => {
  const h = toHeatmap([{ dow: 4, hour: 14, people: 10 }, { dow: 5, hour: 14, people: 9 }, { dow: 4, hour: 20, people: 9 }, { dow: 1, hour: 9, people: 1 }], [9, 14, 20]);
  assert.deepEqual(h.yLabels, ["월", "화", "수", "목", "금", "토", "일"]);
  assert.deepEqual(h.xLabels, ["9", "14", "20"]);
  assert.equal(h.cells[3][1], 10); // 목 14시
  assert.equal(h.cells[0][0], 1);
  assert.equal(h.cells[6][2], 0);
  assert.deepEqual(h.top.map((t) => [t.dow, t.hour]), [[4, 14], [5, 14], [4, 20]]);
});
```
- [ ] **Step 2: 실패 확인 → Step 3: 구현**
  - 기본 시간 범위 `hours` = 6~23시(새벽은 거의 없어 칸만 차지). 0~5시 기록이 있으면 그 시간도 포함(서비스가 rows에서 실제 시간 모아 범위를 정함).
  - visits KPI 4개: 머무는 시간(minutes, up) · 보는 화면(개, up) · 앱으로 들어온 비율(percent, up) · 다시 오기까지(days, down) — 이번/비교 기간 2번 호출.
  - paths RankTable: 열 = 길(`pathChainLabel`) · 횟수.
  - converters ComparisonMetric: aLabel "신청한 사람", bLabel "안 한 사람", items = 들어온 날 · 공고 상세 본 수 · 진단 결과 본 수 · 지원금 본 수 · 찜한 공고, b가 0이면 배수 대신 "안 한 사람 0".
  - exits RankTable: 열 = 마지막 화면(`screenLabel`) · 사람 · 비율.
  - ageService(접힘): 행 = 연령대(`AGE_GROUP_LABELS`), 열 = 서비스별 "N명 · %".
  - 요약 후보: 히트맵 1위 칸("목요일 오후 2시에 가장 많이 들어와요. 알림과 상담 전화는 이 시간이 좋아요.", opportunity), 신청자 vs 비신청 가장 큰 배수 항목(opportunity), 떠나는 화면 1위(bad, sampleSize = total).
  - `patterns-tab.tsx`: `PATTERNS_CARDS` 순서, 히트맵 상위 3칸 테두리.
- [ ] **Step 4: 확인** — 테스트 · tsc · eslint
- [ ] **Step 5: 변경 파일 확인**

---

### Task 14: 마무리 검증

- [ ] **Step 1: 전체 테스트** — `npx tsx --test src/lib/stats/*.test.ts src/features/admin/stats/*.test.ts src/services/stats/*.test.ts` 전부 ok
- [ ] **Step 2: 타입 · 린트** — tsc 출력 없음, `npx eslint src/lib/stats src/features/admin/stats src/services/stats src/app/admin/stats src/app/admin/sales-leads src/app/api/cron/refresh-stats src/services/sales-leads.service.ts` (기존 `<a>` 오류만)
- [ ] **Step 3: 로컬 화면 확인 범위 정리** — 관리자 화면은 로그인이 필요하고 운영 비밀번호는 Claude가 입력하지 않는다. 사용자가 로컬에서 로그인해 볼 항목을 목록으로 만든다: 5개 탭 열림, 옛 주소 `?tab=assessment` 이동, 기간 7/30/90 전환, 영업 "명단 →" 이동, 좁은 화면(375px)에서 표 가로 넘침 없음.
- [ ] **Step 4: Opus 5.5 리뷰 · QA** — Agent `reviewer`, `qa` (보고는 한국어, 파일 수정 금지). 발견 사항 고친 뒤 다시 확인.
- [ ] **Step 5: 사용자 보고** — 바뀐 파일 목록 · 적용한 마이그레이션(0095~0098, 운영 DB에 이미 적용됨을 명시) · 사용자 확인 항목 · "배포해줘" 대기. `vercel.json` 크론은 배포 후부터 돈다는 점, 광고 링크 꼬리표 규칙(spec 5-4) 공유 필요.
