/*
  앱 "최근 7일 구직활동"(확정안 activity.tsx · activity/page.tsx, 12/9)의 순수 계산. 홈 칸의 숫자(app-home.service countRecentActivity)와
  목록 화면(/mypage/activity)이 같은 함수로 센다 — 숫자와 목록 줄 수가 늘 같다.
  바깥 모듈을 가져오지 않는다(kst-days 만). 테스트: activity-view.test.ts (node --import tsx --test)
*/
import { addDaysToKey, kstDateKey } from "./kst-days";

/** 구직활동으로 세는 기록(activity_events.event_type). 보기 · 검색 · 필터처럼 누르기만 한 것은 뺀다. */
export const ACTIVITY_EVENTS = [
  "job_bookmarked",
  "job_apply_clicked",
  "job_application_reported",
  "support_search_completed",
  "support_apply_clicked",
  "assessment_completed",
  "assessment_ai_completed",
  "resume_created",
  "resume_completed",
  "resume_ai_reviewed",
  "resume_review_requested",
  "cover_letter_created",
  "cover_letter_ai_reviewed",
  "consultation_requested",
];

/** 같은 일로 치는 기록 묶음(이력서 만들기 · 완성은 한 번, 지원 누름 · 지원 표시는 한 번) */
const ACTIVITY_GROUP: Record<string, string> = {
  resume_created: "resume",
  resume_completed: "resume",
  job_apply_clicked: "apply",
  job_application_reported: "apply",
  assessment_completed: "assessment",
  assessment_ai_completed: "assessment",
};

/** 회원에게 보이는 말(확정안 RECORDS 의 "요양보호사 공고에 지원" · "직업진단 완료" 같은 짧은 말) */
const ACTIVITY_TITLE: Record<string, string> = {
  job_bookmarked: "공고 찜",
  job_apply_clicked: "공고에 지원",
  job_application_reported: "공고에 지원",
  support_search_completed: "지원금 찾기 완료",
  support_apply_clicked: "지원금 신청 페이지 열기",
  assessment_completed: "직업진단 완료",
  assessment_ai_completed: "AI 직업진단 완료",
  resume_created: "이력서 만들기",
  resume_completed: "이력서 완성",
  resume_ai_reviewed: "이력서 AI 첨삭",
  resume_review_requested: "이력서 첨삭 요청",
  cover_letter_created: "자기소개서 만들기",
  cover_letter_ai_reviewed: "자기소개서 AI 첨삭",
  consultation_requested: "취업 상담 신청",
};

/** activity_events 에서 읽는 줄(본인 것, 최근 7일, ACTIVITY_EVENTS 만) */
export interface ActivityEventRow {
  event_type: string;
  entity_id: string | null;
  occurred_at: string;
}

/** 7일 전 시각(ISO). 홈 숫자와 목록이 같은 창을 쓴다 */
export function activitySinceIso(now: number = Date.now()): string {
  return new Date(now - 7 * 86_400_000).toISOString();
}

const keyOf = (r: Pick<ActivityEventRow, "event_type" | "entity_id">) => `${ACTIVITY_GROUP[r.event_type] ?? r.event_type}:${r.entity_id ?? ""}`;

/**
 * (같은 일 묶음, 대상) 별로 한 번만 남긴다 — 찜을 껐다 켜거나 같은 공고 지원을 여러 번 눌러도 1번. 남는 것은 그 묶음의 가장 최근 줄, 새것이 위.
 * 길이가 곧 "최근 7일 구직활동 N번"이다.
 */
export function dedupeRecentActivity<T extends ActivityEventRow>(rows: T[]): T[] {
  const latest = new Map<string, T>();
  for (const r of rows) {
    const k = keyOf(r);
    const seen = latest.get(k);
    if (!seen || seen.occurred_at < r.occurred_at) latest.set(k, r);
  }
  return [...latest.values()].sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : a.occurred_at > b.occurred_at ? -1 : 0));
}

/** 홈 칸 숫자: 묶은 뒤 줄 수 */
export function countDedupedActivity(rows: ActivityEventRow[]): number {
  return new Set(rows.map(keyOf)).size;
}

/** 목록 줄 제목. 모르는 기록은 "구직활동" */
export function activityTitle(eventType: string): string {
  return ACTIVITY_TITLE[eventType] ?? "구직활동";
}

/** 목록 줄 날짜(확정안 when): 오늘 · 어제 · "3일 전"(한국 날짜로 센다) */
export function activityWhen(iso: string, now: Date | number = Date.now()): string {
  const day = kstDateKey(iso);
  const today = kstDateKey(now);
  if (day >= today) return "오늘";
  if (day === addDaysToKey(today, -1)) return "어제";
  for (let n = 2; n <= 7; n += 1) if (day === addDaysToKey(today, -n)) return `${n}일 전`;
  return "1주 전";
}
