import "server-only";
import { cache } from "react";
import { findCareerProfileByUserId, getJobRepository, getSupportAssessmentSessionRepository } from "@/lib/repositories";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { addDaysToKey, attendanceDayOf, attendanceSinceKey, kstStartIso } from "@/lib/app-shell/kst-days";
import {
  ACTIVITY_EVENTS,
  activitySinceIso,
  activityTitle,
  activityWhen,
  countDedupedActivity,
  dedupeRecentActivity,
  type ActivityEventRow,
} from "@/lib/app-shell/activity-view";
import type { CareerProfile, Job, JobSearchFilter } from "@/types";
import { mockAttendance, mockPointsOn } from "@/mocks/points.mock";

/*
  앱 홈(확정안, 12/7) 회원 데이터. 화면은 features/app-ui/app-home.tsx.
  - 다음 할 일 다섯 단계: 희망 조건 → 직업진단 → 지원금 찾기 → 이력서 쓰기 → 이력서 첨삭. 따로 표를 두지 않고 이미 쌓이는 기록으로 판정한다.
  - 최근 7일 구직활동: activity_events 에서 "한 일"(찜 · 지원 · 진단 · 이력서 · 상담 …)만 센다. 공고 보기 · 검색은 세지 않는다.
  - 출석: point_ledger 의 attendance 줄로 오늘 했는지 · 며칠 이어 왔는지.
  각 조회는 실패해도 홈을 막지 않게 기본값으로 떨어진다.
*/

export const APP_HOME_STEP_IDS = ["profile", "assessment", "support", "resume", "review"] as const;
export type AppHomeStepId = (typeof APP_HOME_STEP_IDS)[number];

/** 이력서 첨삭 단계로 치는 기록 */
const REVIEW_EVENTS = ["resume_ai_reviewed", "resume_review_requested", "resume_section_ai_rewritten"];

const KST_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });
const DAY_MS = 86_400_000;

function admin() {
  const client = createAdminSupabaseClient();
  if (!client) throw new Error("DB 연결이 없습니다.");
  return client;
}

/** 마이페이지 1단계 · 포인트 1회성 "희망 조건"과 같은 기준: 값이 하나라도 있으면 적은 것 */
export function profileFilled(p: CareerProfile | null): boolean {
  if (!p) return false;
  return Boolean(
    p.employmentStatus ||
    p.region ||
    (p.desiredJobCategories ?? []).length ||
    (p.desiredWorkTypes ?? []).length ||
    p.desiredSalaryMin ||
    p.desiredSalaryMax ||
    p.desiredStartTiming,
  );
}

async function loadSteps(userId: string, profile: CareerProfile | null): Promise<Record<AppHomeStepId, boolean>> {
  const db = admin();
  const [assessment, support, resume, review] = await Promise.all([
    db.from("assessment_results").select("id", { count: "exact", head: true }).eq("user_id", userId),
    getSupportAssessmentSessionRepository()
      .findAll({ userId, status: "completed" })
      .then((rows) => rows.length)
      .catch(() => 0),
    db.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", userId),
    db.from("activity_events").select("id").eq("user_id", userId).in("event_type", REVIEW_EVENTS).limit(1),
  ]);
  return {
    profile: profileFilled(profile),
    assessment: (assessment.count ?? 0) > 0,
    support: support > 0,
    resume: (resume.count ?? 0) > 0,
    review: (review.data ?? []).length > 0,
  };
}

/** 최근 7일 구직활동 줄(본인 것). 묶기 · 세기는 activity-view 가 한다(홈 숫자와 목록 화면이 같은 기준) */
async function readRecentActivity(userId: string): Promise<ActivityEventRow[]> {
  const { data, error } = await admin()
    .from("activity_events")
    .select("event_type, entity_id, occurred_at")
    .eq("user_id", userId)
    .gte("occurred_at", activitySinceIso())
    .in("event_type", ACTIVITY_EVENTS)
    .order("occurred_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as ActivityEventRow[];
}

/** 최근 7일 구직활동: (같은 일 묶음, 대상) 별로 한 번만 센다. 찜을 껐다 켜거나 같은 공고 지원을 여러 번 눌러도 1번 */
async function countRecentActivity(userId: string): Promise<number> {
  return countDedupedActivity(await readRecentActivity(userId));
}

export interface RecentActivityItem {
  id: string;
  title: string;
  /** 대상 이름(공고 제목 등). 못 찾으면 없음 */
  detail?: string;
  when: string;
}

/**
 * 최근 7일 구직활동 목록(앱 /mypage/activity, 확정안 activity/page.tsx). 홈 숫자와 같은 줄 · 같은 묶기라 줄 수가 숫자와 같다.
 * 공고 · 지원금 기록은 대상 이름을 한 번에 읽어 붙인다(읽기만, 지워진 공고는 이름 없이). 못 읽으면 던진다(화면이 안내를 띄운다)
 */
export async function listRecentActivity(userId: string): Promise<RecentActivityItem[]> {
  const rows = dedupeRecentActivity(await readRecentActivity(userId));
  const db = admin();
  const idsOf = (types: string[]) => [...new Set(rows.filter((r) => types.includes(r.event_type) && r.entity_id).map((r) => r.entity_id as string))];
  const jobIds = idsOf(["job_bookmarked", "job_apply_clicked", "job_application_reported"]);
  const programIds = idsOf(["support_apply_clicked"]);
  const [jobs, programs] = await Promise.all([
    jobIds.length ? db.from("jobs").select("id, title").in("id", jobIds) : Promise.resolve({ data: [] }),
    programIds.length ? db.from("support_programs").select("id, title").in("id", programIds) : Promise.resolve({ data: [] }),
  ]);
  const names = new Map<string, string>();
  for (const r of [...((jobs.data ?? []) as { id: string; title: string }[]), ...((programs.data ?? []) as { id: string; title: string }[])]) {
    if (r.title?.trim()) names.set(r.id, r.title.trim());
  }
  const now = Date.now();
  return rows.map((r, k) => ({
    id: `${k}-${r.event_type}-${r.entity_id ?? ""}`,
    title: activityTitle(r.event_type),
    detail: r.entity_id ? names.get(r.entity_id) : undefined,
    when: activityWhen(r.occurred_at, now),
  }));
}

export interface AttendanceState {
  /** 휴대폰 인증을 마쳤는지(인증 전에는 출석 포인트가 쌓이지 않는다) */
  verified: boolean;
  checkedToday: boolean;
  /** 오늘(했으면) 또는 어제까지 이어 온 날 수. 끊겼으면 0 */
  streak: number;
  /** 오늘 출석하면 받는 포인트. 인증 뒤 7일은 첫 주 금액(DB grant_points 와 같은 규칙). 출석 규칙이 꺼져 있으면 0 */
  amount: number;
  /** 첫 주 금액이면 true(안내 문구용) */
  firstWeek: boolean;
}

const STREAK_LOOKBACK = 400;

async function loadAttendance(userId: string): Promise<AttendanceState> {
  // 로컬 미리보기(Mock Mode): 포인트 DB 가 없어 가짜 값으로 화면만 보여 준다(mocks/points.mock.ts). 운영에서는 타지 않는다
  if (mockPointsOn()) return mockAttendance();
  const db = admin();
  const [ledger, rules, phone] = await Promise.all([
    db
      .from("point_ledger")
      .select("created_at")
      .eq("user_id", userId)
      .eq("reason", "attendance")
      .gt("amount", 0)
      .order("created_at", { ascending: false })
      .limit(STREAK_LOOKBACK),
    db.from("point_rules").select("reason, amount, enabled").in("reason", ["attendance", "attendance_first_week"]),
    db.from("point_phones").select("phone, verified_at").eq("user_id", userId).maybeSingle(),
  ]);
  // supabase 는 실패해도 던지지 않는다. 하나라도 실패면 던져 카드를 숨긴다(이미 출석한 사람에게 "출석하기"가 보이지 않게)
  const failed = ledger.error ?? rules.error ?? phone.error;
  if (failed) throw failed;
  const days = new Set(((ledger.data ?? []) as { created_at: string }[]).map((r) => KST_DATE.format(new Date(r.created_at))));
  const today = KST_DATE.format(new Date());
  const checkedToday = days.has(today);
  // 오늘 했으면 오늘부터, 아직이면 어제부터 거꾸로 이어진 날을 센다
  let streak = 0;
  for (let i = checkedToday ? 0 : 1; i <= STREAK_LOOKBACK; i += 1) {
    if (!days.has(KST_DATE.format(new Date(Date.now() - i * DAY_MS)))) break;
    streak += 1;
  }

  const rule = new Map(((rules.data ?? []) as { reason: string; amount: number; enabled: boolean }[]).map((r) => [r.reason, r]));
  const base = rule.get("attendance");
  const firstWeekRule = rule.get("attendance_first_week");
  const p = phone.data as { phone: string; verified_at: string } | null;
  let firstWeek = false;
  if (base?.enabled && firstWeekRule?.enabled) {
    if (p) {
      // 번호가 처음 인증된 때(탈퇴 뒤 재가입이면 예전 인증 시각): grant_points 와 같은 계산
      const { data: claim } = await db
        .from("point_onetime_claims")
        .select("claimed_at")
        .eq("phone", p.phone)
        .eq("reason", "phone_verified")
        .order("claimed_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      const claimed = (claim as { claimed_at?: string } | null)?.claimed_at;
      const first = Math.min(Date.parse(p.verified_at), claimed ? Date.parse(claimed) : Infinity);
      firstWeek = first > Date.now() - 7 * DAY_MS;
    } else {
      // 아직 인증 전: 인증하면 첫 주 금액부터 받는다
      firstWeek = true;
    }
  }
  const amount = !base?.enabled ? 0 : firstWeek ? Number(firstWeekRule?.amount ?? base.amount) : Number(base.amount ?? 0);
  return { verified: Boolean(p), checkedToday, streak, amount, firstWeek };
}

/**
 * 출석 체크 화면(확정안 attendance.tsx, 12/8 3차)의 이번 주 도장 · 이번 달 달력 재료: 이번 주 · 이번 달을 덮는 출석 줄(point_ledger attendance, 본인 것만).
 * 날짜는 DB 가 적은 한국 날짜(ref_key), 금액은 실제 받은 값(첫 주 금액 포함). 못 읽으면 던진다(화면은 달력 대신 안내).
 */
export async function loadAttendanceDays(userId: string, todayKey: string): Promise<{ day: string; amount: number }[]> {
  const { data, error } = await admin()
    .from("point_ledger")
    .select("ref_key, amount, created_at")
    .eq("user_id", userId)
    .eq("reason", "attendance")
    .gt("amount", 0)
    .gte("created_at", kstStartIso(addDaysToKey(attendanceSinceKey(todayKey), -1)))
    .order("created_at", { ascending: false })
    .limit(80);
  if (error) throw error;
  return ((data ?? []) as { ref_key: string | null; amount: number; created_at: string }[]).map((r) => ({
    day: attendanceDayOf(r.ref_key, r.created_at),
    amount: Number(r.amount ?? 0),
  }));
}

export interface AppHomeMemberData {
  steps: Record<AppHomeStepId, boolean>;
  recentActivity: number;
  attendance: AttendanceState | null;
}

/** 한 요청 안에서 프로필을 한 번만 읽는다(다음 할 일 · 지역 탭이 같이 쓴다) */
export const getAppHomeProfile = cache(async (userId: string): Promise<CareerProfile | null> =>
  findCareerProfileByUserId(userId).catch(() => null),
);

export async function loadAppHomeMember(userId: string, withPoints: boolean): Promise<AppHomeMemberData> {
  const profile = await getAppHomeProfile(userId);
  const [steps, recentActivity, attendance] = await Promise.all([
    loadSteps(userId, profile).catch((e) => {
      console.error("[app-home] 다음 할 일 조회 실패", e);
      return { profile: profileFilled(profile), assessment: false, support: false, resume: false, review: false };
    }),
    countRecentActivity(userId).catch((e) => {
      console.error("[app-home] 구직활동 수 조회 실패", e);
      return 0;
    }),
    withPoints
      ? loadAttendance(userId).catch((e) => {
          console.error("[app-home] 출석 조회 실패", e);
          return null;
        })
      : Promise.resolve(null),
  ]);
  return { steps, recentActivity, attendance };
}

/**
 * 회원의 "조건별로 둘러보기" 탭 공고(내 지역 최신 · 경력 무관 · 마감 임박). 희망 지역이 있으면 그 지역 안에서 고른다
 * (일자리 찾기 목록도 지역을 안 고르면 희망 지역으로 연다 → 더 보기와 같은 결과). 탭마다 5건, 건수는 세지 않는다.
 */
const TAB_SIZE = 5;

export async function loadRegionTabs(profile: CareerProfile | null): Promise<{ latest: Job[]; beginner: Job[]; closing: Job[] } | null> {
  if (!profile?.region) return null;
  const repo = getJobRepository();
  const base: JobSearchFilter = {
    activeOnly: true,
    page: 1,
    pageSize: TAB_SIZE,
    withTotal: false,
    region: profile.region,
  };
  const run = (f: Partial<JobSearchFilter>) =>
    repo
      .search({ ...base, ...f })
      .then((r) => r.items)
      .catch((e) => {
        console.error("[app-home] 지역 공고 조회 실패", e);
        return [] as Job[];
      });
  const [latest, beginner, closing] = await Promise.all([
    run({ sort: "latest" }),
    run({ isBeginnerFriendly: true, sort: "latest" }),
    run({ closingWithinDays: 7, sort: "deadline" }),
  ]);
  return { latest, beginner, closing };
}
