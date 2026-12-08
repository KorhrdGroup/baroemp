import "server-only";
import { getJobApplicationRepository, getJobBookmarkRepository } from "@/lib/repositories";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { listMyDirectApplications } from "@/services/employer/direct-application.service";
import { countAppliedJobs, countDistinctJobs } from "@/lib/app-shell/my-view";

/*
  앱 마이(확정안 MyHome, 12/8 2차) 회원 데이터. 화면은 features/app-ui/app-my.tsx.
  모든 읽기는 로그인한 회원 자신의 user_id 로만 거른다(부르는 쪽이 세션에서 얻은 id 만 넘긴다).
  하나가 실패해도 마이 화면은 열리게, 실패하면 0 · 빈 목록 · null 로 떨어진다(화면은 null 이면 그 칸을 감춘다).
*/

const DAY_MS = 86_400_000;
/** 최근 본 공고를 세는 기간. 확정안 "최근 본 공고"에 기간 기준이 없어 한 달로 정했다. 3차 최근 본 목록도 같은 기준을 써야 수가 맞는다 */
export const RECENT_VIEW_DAYS = 30;
/** 한 달 상세 보기 기록 중 읽을 최대 줄 수(같은 공고를 여러 번 본 줄도 있다). 넘으면 이 안에서 센 값 */
const RECENT_VIEW_ROW_LIMIT = 1000;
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

/** 찜 · 지원 · 최근 본 공고 수 */
export async function loadAppMyCounts(userId: string): Promise<AppMyCounts> {
  const [saved, applications, direct, viewed] = await Promise.all([
    getJobBookmarkRepository()
      .findAllByUser(userId)
      .then((rows) => rows.length)
      .catch(() => 0),
    getJobApplicationRepository()
      .findAllByUser(userId)
      .then((rows) => rows.map((r) => r.jobId))
      .catch(() => [] as string[]),
    listMyDirectApplications(userId).catch(() => []),
    countRecentlyViewedJobs(userId).catch((e) => {
      console.error("[app-my] 최근 본 공고 수 조회 실패", e);
      return 0;
    }),
  ]);
  return { saved, applied: countAppliedJobs(applications, direct), viewed };
}

/** 최근 RECENT_VIEW_DAYS 일 동안 상세를 연 서로 다른 공고 수(activity_events job_detail_viewed, 본인 것만) */
async function countRecentlyViewedJobs(userId: string): Promise<number> {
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
  return countDistinctJobs(((data ?? []) as { entity_id: string | null }[]).map((r) => r.entity_id));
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
