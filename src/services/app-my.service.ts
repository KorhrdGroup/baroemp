import "server-only";
import { getJobApplicationRepository, getJobBookmarkRepository } from "@/lib/repositories";
import { isUuid } from "@/lib/repositories/supabase/query-helpers";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { listMyDirectApplications } from "@/services/employer/direct-application.service";
import {
  daysLeftUntil,
  distinctInOrder,
  listableJob,
  mergeApplied,
  RECENT_VIEW_DAYS,
  RECENT_VIEW_LIST_LIMIT,
  type MyJobsTab,
  type SelfApplyStage,
} from "@/lib/app-shell/my-jobs-view";
import { deadlineLabel } from "@/features/jobs/job-card";
import { labelRegion } from "@/lib/labels";
import { splitSalary } from "@/lib/salary";
import type { Job, Region } from "@/types";

/*
  앱 마이(확정안 MyHome, 12/8 2차) · 찜 · 지원 · 최근 본 목록(3차) 회원 데이터. 화면은 features/app-ui/app-my.tsx · app-my-jobs.tsx.
  모든 읽기는 로그인한 회원 자신의 user_id 로만 거른다(부르는 쪽이 세션에서 얻은 id 만 넘긴다).
  하나가 실패해도 마이 화면은 열리게, 실패하면 0 · 빈 목록 · null 로 떨어진다(화면은 null 이면 그 칸을 감춘다).
*/

const DAY_MS = 86_400_000;
/** 한 달 상세 보기 기록 중 읽을 최대 줄 수(같은 공고를 여러 번 본 줄도 있다) */
const RECENT_VIEW_ROW_LIMIT = 1000;
/** 공고를 한 번에 읽는 묶음(주소 길이 한도 안) */
const JOB_CHUNK = 100;
/** 마이에 보일 상담 신청 수(새것부터) */
const CONSULT_LIMIT = 5;

function admin() {
  const client = createAdminSupabaseClient();
  if (!client) throw new Error("DB 연결이 없습니다.");
  return client;
}

export interface AppMyCounts {
  saved: number;
  applied: number;
  viewed: number;
}

/** 찜 · 지원 · 최근 본 공고 수. 목록 화면(/mypage/jobs)과 같은 읽기 · 같은 거르기(listableJob)로 센다. 못 읽은 칸은 0 */
export async function loadAppMyCounts(userId: string): Promise<AppMyCounts> {
  const lists = await loadAppMyJobs(userId);
  return { saved: lists.saved?.length ?? 0, applied: lists.applied?.length ?? 0, viewed: lists.viewed?.length ?? 0 };
}

/** 찜 · 지원 · 최근 본 목록의 공고 카드 한 장(확정안 MyJobs 카드: 회사 · 동네 / 제목 / 급여 · 마감) */
export interface MyJobCard {
  id: string;
  title: string;
  company: string;
  place: string;
  /** "월급" 등. 없으면 "" */
  salaryType: string;
  salary: string;
  deadline: string;
  /** 마감 7일 안(마감 글자만 빨강) */
  urgent: boolean;
  /** 숨긴 공고(신고 · 관리자). 지원 탭에만 남고 링크 없이 "숨겨진 공고"로 보인다 */
  hidden: boolean;
}

export interface MyAppliedCard extends MyJobCard {
  /** 회원이 표시한 단계. 직접 지원이면 쓰지 않는다 */
  stage: SelfApplyStage | null;
  /** 사장님 보드 직접 지원 상태(사장님이 바꾼다, 회원은 못 바꾼다) */
  direct: string | null;
}

/** 탭마다 목록. 그 탭 재료를 못 읽으면 null(화면은 "불러오지 못했어요", 마이 수는 0) */
export interface AppMyJobs {
  saved: MyJobCard[] | null;
  applied: MyAppliedCard[] | null;
  viewed: MyJobCard[] | null;
}

/**
 * 찜 · 지원 · 최근 본 공고 목록(본인 user_id 로만 읽는다). 공고는 한 번에 묶어 읽고(지운 공고는 빠진다),
 * 탭마다 listableJob 으로 거른다 — 마이 세 칸 수(loadAppMyCounts)도 이 함수를 그대로 쓴다.
 */
export async function loadAppMyJobs(userId: string): Promise<AppMyJobs> {
  const [saved, applications, direct, viewed] = await Promise.all([
    getJobBookmarkRepository()
      .findAllByUser(userId)
      .then((rows) => rows.map((r) => r.jobId))
      .catch((e) => {
        console.error("[app-my] 찜 목록 조회 실패", e);
        return null;
      }),
    getJobApplicationRepository()
      .findAllByUser(userId)
      .catch((e) => {
        console.error("[app-my] 지원 기록 조회 실패", e);
        return null;
      }),
    listMyDirectApplications(userId).catch((e) => {
      console.error("[app-my] 직접 지원 조회 실패", e);
      return [];
    }),
    listRecentlyViewedJobIds(userId).catch((e) => {
      console.error("[app-my] 최근 본 공고 조회 실패", e);
      return null;
    }),
  ]);
  // 직접 지원만 못 읽었으면 표시한 지원으로만 보인다(직접 지원도 job_applications 에 함께 남는다)
  const applied = applications ? mergeApplied(applications, direct) : null;
  const ids = [...new Set([...(saved ?? []), ...(applied ?? []).map((a) => a.jobId), ...(viewed ?? [])])].filter(isUuid);
  const jobs = await loadJobCards(ids).catch((e) => {
    console.error("[app-my] 공고 조회 실패", e);
    return null;
  });
  // 공고를 못 읽으면 보여 줄 게 있는 탭만 "못 불러옴", 원래 빈 탭은 빈 목록으로 둔다(12/8 리뷰)
  if (!jobs) {
    const emptyOrNull = <T,>(list: T[] | null) => (list && list.length === 0 ? [] : null);
    return { saved: emptyOrNull(saved), applied: emptyOrNull(applied), viewed: emptyOrNull(viewed) };
  }
  const pick = (tab: MyJobsTab, list: string[] | null) =>
    list ? list.filter((id) => listableJob(tab, jobs.get(id))).map((id) => jobs.get(id)!) : null;
  return {
    saved: pick("saved", saved),
    applied: applied
      ? applied.filter((a) => listableJob("applied", jobs.get(a.jobId))).map((a) => ({ ...jobs.get(a.jobId)!, stage: a.stage, direct: a.direct }))
      : null,
    viewed: pick("viewed", viewed),
  };
}

/** 최근 RECENT_VIEW_DAYS 일 동안 상세를 연 서로 다른 공고, 최근 본 순(activity_events job_detail_viewed, 본인 것만) */
async function listRecentlyViewedJobIds(userId: string): Promise<string[]> {
  const since = new Date(Date.now() - RECENT_VIEW_DAYS * DAY_MS).toISOString();
  const { data, error } = await admin()
    .from("activity_events")
    .select("entity_id")
    .eq("user_id", userId)
    .eq("event_type", "job_detail_viewed")
    .gte("occurred_at", since)
    .order("occurred_at", { ascending: false })
    .limit(RECENT_VIEW_ROW_LIMIT);
  if (error) throw error;
  // entity_id 는 text 라 공고 번호가 아닌 값이 섞이면 jobs.id(uuid) 조회가 통째로 실패한다 → 걸러 낸다(12/8 리뷰)
  const ids = ((data ?? []) as { entity_id: string | null }[]).map((r) => r.entity_id).filter((id) => id != null && isUuid(id));
  return distinctInOrder(ids, RECENT_VIEW_LIST_LIMIT);
}

type JobCardRow = {
  id: string;
  title: string | null;
  company_name: string | null;
  region: string | null;
  region_sigungu: string | null;
  salary_type: string | null;
  salary_text: string | null;
  apply_deadline: string | null;
  hidden_reason: string | null;
};

/** 공고 번호들 → 카드(있는 공고만). 묶음으로 읽는다 */
async function loadJobCards(ids: string[]): Promise<Map<string, MyJobCard>> {
  const out = new Map<string, MyJobCard>();
  if (ids.length === 0) return out;
  const db = admin();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += JOB_CHUNK) chunks.push(ids.slice(i, i + JOB_CHUNK));
  const results = await Promise.all(
    chunks.map((chunk) =>
      db
        .from("jobs")
        .select("id, title, company_name, region, region_sigungu, salary_type, salary_text, apply_deadline, hidden_reason")
        .in("id", chunk),
    ),
  );
  for (const { data, error } of results) {
    if (error) throw error;
    for (const r of (data ?? []) as JobCardRow[]) out.set(String(r.id), toCard(r));
  }
  return out;
}

/** 카드 값: 지역은 공고 카드와 같이 "시·도 + 시·군·구 첫 낱말"(job-card shortLocation), 급여는 splitSalary, 마감은 deadlineLabel */
function toCard(r: JobCardRow): MyJobCard {
  const salary = splitSalary({ salaryType: (r.salary_type ?? undefined) as Job["salaryType"], salaryText: r.salary_text ?? undefined });
  const left = daysLeftUntil(r.apply_deadline);
  const sido = r.region ? labelRegion(r.region as Region) : "";
  const sigungu = r.region_sigungu?.trim().split(/\s+/)[0];
  return {
    id: String(r.id),
    title: r.title ?? "",
    company: r.company_name ?? "",
    place: [sido, sigungu].filter(Boolean).join(" "),
    salaryType: salary.typeLabel ?? "",
    salary: salary.amount,
    deadline: deadlineLabel(left),
    urgent: left !== null && left >= 0 && left <= 7,
    hidden: Boolean(r.hidden_reason),
  };
}

/**
 * 교육포인트용으로 문자 인증한 번호(point_phones, 본인 것만). 없으면 null(인증 전). 못 읽으면 undefined(모름 — 화면은 인증 표시를 감춘다).
 * 앱 설정 "휴대폰 인증" · 내 정보 "인증 완료" 표시에 쓴다.
 */
export async function getVerifiedPointPhone(userId: string): Promise<string | null | undefined> {
  try {
    const { data, error } = await admin().from("point_phones").select("phone").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    return (data as { phone?: string | null } | null)?.phone ?? null;
  } catch (e) {
    console.error("[app-my] 인증 번호 조회 실패", e);
    return undefined;
  }
}

export interface MyConsultation {
  id: string;
  createdAt: string;
  channel: string;
  status: string;
}

/**
 * 내 상담 신청 내역(consultation_requests, 0091). 표는 서버(service_role)만 읽으므로 여기서 본인 user_id 로만 거른다.
 * 비회원으로 신청한 뒤 가입한 것은 가입 때 회원 것으로 옮겨져(identity-link.service) 함께 보인다.
 * 이름 · 연락처 · 신청 글(topic)은 읽지 않는다. 손님 때 낸 신청은 기기 쿠키 기준으로 옮겨져, 가족 · 공용 기기에서는
 * 남의 신청이 섞일 수 있기 때문이다(12/8 리뷰). 화면에는 정해진 제목 · 날짜 · 상담 방식 · 상태만. 못 읽으면 null(화면은 상담 구역을 빈 상태 대신 감춘다).
 */
export async function listMyConsultations(userId: string): Promise<MyConsultation[] | null> {
  try {
    const { data, error } = await admin()
      .from("consultation_requests")
      .select("id, channel, status, created_at")
      .eq("user_id", userId)
      .neq("status", "spam")
      .order("created_at", { ascending: false })
      .limit(CONSULT_LIMIT);
    if (error) throw error;
    return ((data ?? []) as { id: string; channel: string; status: string; created_at: string }[]).map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      channel: r.channel,
      status: r.status,
    }));
  } catch (e) {
    console.error("[app-my] 상담 신청 내역 조회 실패", e);
    return null;
  }
}
