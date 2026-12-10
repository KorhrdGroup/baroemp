/*
  앱 직종 묶음(확정안 categories.ts CATEGORIES, 12/9) — 앱 일자리 목록 조건 판 · 지도 직종 칸 · 카드 꼬리표(categoryGroupLabel)가 같은 이름 · 같은 차례를 쓴다.
  key 는 웹 직종 묶음(lib/jobs/job-category-groups.ts)과 같다 — 그래서 공고 거르기(워크넷 코드 앞자리)와 주소 category= 값은 웹 · 앱 · 지도 · 목록이 그대로 이어진다.
  웹 묶음(이름 · 아홉 개 차례)은 그대로 두고, 앱은 확정안의 일곱 개 · 짧은 이름만 보인다.
  확정안에 없는 웹 묶음(사회복지사 · 보육·아동돌봄)은 주소 · 희망 직종으로 들어오면 웹 이름으로 따로 보인다(진단 6자리 코드와 같은 자리).
  테스트: app-job-categories.test.ts (node --import tsx --test)
*/
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";

/** 확정안 차례 · 이름. 코드 앞자리는 같은 key 의 웹 묶음 것 */
export const APP_JOB_CATEGORIES: { key: string; label: string }[] = [
  { key: "care_worker", label: "요양보호" },
  { key: "cook", label: "조리·주방" },
  { key: "facility_cleaning", label: "미화·시설" },
  { key: "security", label: "경비·보안" },
  { key: "logistics_driver", label: "배송·운전" },
  { key: "nurse_assistant", label: "간호조무" },
  { key: "office_admin", label: "사무·행정" },
];

const APP_LABEL = new Map(APP_JOB_CATEGORIES.map((c) => [c.key, c.label]));

/** 앱 칸에 있는 묶음인지 */
export function isAppCategoryKey(token: string): boolean {
  return APP_LABEL.has(token);
}

/** 묶음 key 의 앱 이름. 앱 칸에 없는 웹 묶음은 웹 이름, 모르는 값은 undefined */
export function appCategoryLabel(token: string): string | undefined {
  return APP_LABEL.get(token) ?? JOB_CATEGORY_GROUPS.find((g) => g.key === token)?.label;
}

/** 워크넷 6자리 직종 코드가 속한 묶음 key(가장 길게 맞는 앞자리). 어디에도 없으면 undefined */
export function categoryKeyOfCode(code: string | null | undefined): string | undefined {
  if (!code) return undefined;
  let best: { key: string; len: number } | undefined;
  for (const g of JOB_CATEGORY_GROUPS) {
    for (const p of g.prefixes) {
      if (code.startsWith(p) && (!best || p.length > best.len)) best = { key: g.key, len: p.length };
    }
  }
  return best?.key;
}

/* 직종 코드가 없는 공고의 그림을 제목에서 짐작한다(카드 그림 전용 — 거르기 · 꼬리표에는 쓰지 않는다) */
const TITLE_HINTS: [RegExp, string][] = [
  [/요양|돌봄|간병|활동지원/, "care_worker"],
  [/간호/, "nurse_assistant"],
  [/조리|주방|급식|찬모/, "cook"],
  [/경비|보안|주차/, "security"],
  [/배송|택배|운전|기사|물류|납품|배달/, "logistics_driver"],
  [/미화|청소|시설|환경/, "facility_cleaning"],
  [/사무|행정|경리|총무|회계/, "office_admin"],
];

/** 공고 카드 왼쪽 위 직종 그림의 묶음 key: 직종 코드가 속한 앱 묶음, 없으면 제목에서 짐작, 그래도 없으면 null(서류 가방) */
export function cardCategoryKey(code: string | null | undefined, title: string): string | null {
  const byCode = code && isAppCategoryKey(code) ? code : categoryKeyOfCode(code);
  if (byCode && isAppCategoryKey(byCode)) return byCode;
  return TITLE_HINTS.find(([re]) => re.test(title))?.[1] ?? null;
}
