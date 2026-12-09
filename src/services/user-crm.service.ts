import { listUiEventsForUser } from "./ui-events.service";
import { activityEventLogger } from "@/lib/activity/event-logger";
import { isSupabaseMode } from "@/lib/data/mode";
import { matchingEngine } from "@/lib/matching/engine";
import {
  findCareerProfileByUserId,
  getAssessmentResultRepository,
  getConsultationRepository,
  getLeadRepository,
  getProfileRepository,
  getSupportProgramRepository,
  getUserAcquisitionRepository,
} from "@/lib/repositories";
import { attachRecommendationRulesToAll } from "@/lib/content/with-rules";
import { mockActivityEvents } from "@/mocks/activity-events.mock";
import { mockJobRoles } from "@/mocks/job-roles.mock";
import type {
  ActivityEvent,
  AppRole,
  Profile,
  RecommendedItem,
  UserContactConsents,
  UserCrmDetail,
  UserResumeSummary,
} from "@/types";
import { listContents } from "./content.service";
import { getCandidateJobsForUser } from "./job-curation.service";
import { getUserJobBehaviorSummary } from "./job-behavior-summary.service";
import { getUserSupportBehaviorSummary } from "./support-behavior-summary.service";
import { listAdminUsersPaged } from "./admin-user-list.service";
import { listResumesForUser } from "./resume.service";
import { listCoverLettersForUser } from "./cover-letter.service";
import { listCareerGapSummariesForUser } from "./career-gap-engine.service";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 앱 알림 허용 기기로 셀 기준: 최근 이 기간 안에 앱을 연 기기만(오래된 토큰은 알림을 꺼도 남아 있다). */
const PUSH_RECENT_DAYS = 60;

/** 활동 기록의 대상(공고 · 콘텐츠 · 이력서 · 자소서)이 번호로만 남은 경우 제목을 찾아 붙일 표(이사님 요청 15번). */
const ENTITY_TITLE_TABLES: Record<string, string> = {
  job: "jobs",
  content: "contents",
  resume: "resumes",
  cover_letter: "cover_letters",
};

/**
 * 활동 기록 중 제목 없이 번호(entity_id)만 남은 것에 제목을 붙인다.
 * 화면은 metadata.title 을 먼저 보여 주므로 거기에 채운다. 못 찾으면(지워진 공고 등) 그대로 둔다.
 */
async function attachEntityTitles(events: ActivityEvent[]): Promise<ActivityEvent[]> {
  const client = createAdminSupabaseClient();
  if (!client) return events;
  const idsByType = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.entityId || !e.entityType || !ENTITY_TITLE_TABLES[e.entityType]) continue;
    if (typeof e.metadata?.title === "string" && e.metadata.title.trim()) continue;
    // 찾는 표의 id 는 uuid 다. 예전 mock id 같은 값이 하나라도 섞이면 .in() 전체가 실패하므로 걸러 둔다.
    if (!UUID_RE.test(e.entityId)) continue;
    if (!idsByType.has(e.entityType)) idsByType.set(e.entityType, new Set());
    idsByType.get(e.entityType)!.add(e.entityId);
  }
  if (idsByType.size === 0) return events;
  const titles = new Map<string, string>();
  await Promise.all(
    [...idsByType].map(async ([type, ids]) => {
      const { data, error } = await client.from(ENTITY_TITLE_TABLES[type]).select("id,title").in("id", [...ids]);
      if (error) {
        console.error("[user-crm] entity titles failed", type, error.message);
        return;
      }
      for (const row of (data ?? []) as { id: string; title: string | null }[]) {
        if (row.title?.trim()) titles.set(`${type}:${row.id}`, row.title.trim());
      }
    }),
  );
  return events.map((e) => {
    const title = e.entityType && e.entityId ? titles.get(`${e.entityType}:${e.entityId}`) : undefined;
    return title ? { ...e, metadata: { ...(e.metadata ?? {}), title } } : e;
  });
}

/**
 * 관리자 회원상세("이력서/자소서" 섹션, 스펙 38번) + 마이페이지(스펙 51번)에서 공유하는 요약.
 * 이력서 원문/자소서 원문은 절대 담지 않고, 개수/완성도/최근수정일 등 메타 정보만 노출한다.
 */
async function buildUserResumeSummary(userId: string, allActivities: ActivityEvent[]): Promise<UserResumeSummary> {
  const [resumes, coverLetters] = await Promise.all([listResumesForUser(userId), listCoverLettersForUser(userId)]);
  const primary = resumes.find((r) => r.isPrimary) ?? resumes[0];
  /* 목록은 대표를 맨 앞에 두므로, 최근에 손 본 것은 따로 고른다. */
  const recent = [...resumes].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
  const lastAiReview = allActivities
    .filter((a) => a.userId === userId && a.eventType === "resume_ai_reviewed")
    .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1))[0];

  return {
    resumeCount: resumes.length,
    primaryResume: primary
      ? {
          id: primary.id,
          title: primary.title,
          completeness: primary.completeness,
          desiredJobTitle: primary.desiredJobTitle,
          updatedAt: primary.updatedAt,
        }
      : undefined,
    recentResume: recent
      ? {
          id: recent.id,
          title: recent.title,
          completeness: recent.completeness,
          updatedAt: recent.updatedAt,
        }
      : undefined,
    recentCoverLetter: coverLetters[0]
      ? {
          id: coverLetters[0].id,
          title: coverLetters[0].title,
          updatedAt: coverLetters[0].updatedAt,
        }
      : undefined,
    coverLetterCount: coverLetters.length,
    lastCoverLetterUpdatedAt: coverLetters[0]?.updatedAt,
    lastAiReviewedAt: lastAiReview?.occurredAt,
    targetJobIds: [...new Set(resumes.map((r) => r.targetJobId).filter((v): v is string => Boolean(v)))],
  };
}

/** 연락 동의를 종류별로 모은다(이사님 요청 18번). 표를 못 읽으면 "동의 없음"으로 보인다(연락 쪽으로 틀리지 않게). */
async function loadContactConsents(profile: Profile): Promise<UserContactConsents> {
  const base: UserContactConsents = {
    marketing: profile.marketingConsent,
    marketingAt: profile.marketingConsentAt,
    jobAlert: false,
    push: false,
    pushPlatforms: [],
  };
  const client = createAdminSupabaseClient();
  if (!client) return base;
  const [alertRes, pushRes] = await Promise.all([
    client.from("job_alert_settings").select("enabled,consented_at").eq("user_id", profile.id).maybeSingle(),
    client
      .from("push_tokens")
      .select("platform")
      .eq("user_id", profile.id)
      .gte("last_seen_at", new Date(Date.now() - PUSH_RECENT_DAYS * 86_400_000).toISOString()),
  ]);
  if (alertRes.error) console.error("[user-crm] job_alert_settings failed", alertRes.error.message);
  if (pushRes.error) console.error("[user-crm] push_tokens failed", pushRes.error.message);
  const alert = alertRes.data as { enabled: boolean | null; consented_at: string | null } | null;
  const platforms = [...new Set(((pushRes.data ?? []) as { platform: string | null }[]).map((r) => r.platform ?? "기타"))];
  return {
    ...base,
    // 실제 발송(job-alert.service)과 같은 기준: 켜져 있고 동의 시각도 있어야 보낸다.
    jobAlert: Boolean(alert?.enabled && alert?.consented_at),
    jobAlertAt: alert?.consented_at ?? undefined,
    push: platforms.length > 0,
    pushPlatforms: platforms,
  };
}

function toGrade(score: number): RecommendedItem["grade"] {
  if (score >= 60) return "A";
  if (score >= 40) return "B";
  if (score >= 20) return "C";
  return "D";
}

async function ensureActivitySeed(): Promise<void> {
  // Supabase Mode에서는 데모용 Mock 이벤트를 실제 DB에 주입하지 않는다.
  if (isSupabaseMode()) return;
  if ((await activityEventLogger.getRecentEvents(1)).length > 0) return;
  for (const event of mockActivityEvents) {
    await activityEventLogger.log({
      userId: event.userId,
      eventType: event.eventType,
      entityType: event.entityType,
      entityId: event.entityId,
      metadata: event.metadata,
      occurredAt: event.occurredAt,
    });
  }
}

/**
 * 스펙 24/25번: /admin/users 실DB 전환. 검색/필터/페이지네이션이 필요한 목록 조회는
 * admin-user-list.service.ts의 listAdminUsersPaged()로 분리했다 (N+1 방지를 위해 페이지 단위로만
 * career_profiles/leads/user_acquisition을 batch 조회). 이 함수는 기존 호출부(세그먼트 필터 없는
 * 전체 목록이 필요한 곳) 호환을 위해 유지하되, 내부적으로 페이지네이션 없이 전체를 1회 조회한다.
 */
export async function listAdminUsers() {
  const { items } = await listAdminUsersPaged({ page: 1, pageSize: 500 });
  return items;
}

/**
 * 프로필 레코드가 아직 없는 사용자를 위한 최소 프로필.
 * 가입 직후처럼 profiles 행이 생기기 전이어도 마이페이지가 열려야 한다.
 */
function buildFallbackProfile(identity?: FallbackIdentity): Profile | null {
  if (!identity) return null;
  const now = new Date().toISOString();
  return {
    id: identity.id,
    name: identity.name,
    email: identity.email,
    role: identity.role,
    marketingConsent: false,
    createdAt: now,
    updatedAt: now,
    lastActiveAt: now,
  };
}

export interface FallbackIdentity {
  id: string;
  name?: string;
  email?: string;
  role: AppRole;
}

/** 마이페이지가 쓰는 부분만. 관리자 상세(getUserCrmDetail)의 리드·지원제도 전체·추천 매칭은 회원 화면에 안 쓴다. */
export type MyPageDetail = Pick<UserCrmDetail, "profile" | "careerProfile" | "assessmentResults" | "resumeSummary">;

/**
 * 마이페이지용 회원 상세.
 * getUserCrmDetail 은 관리자 CRM 용이라 리드 전체·지원제도 전체·후보 공고 500건·매칭 엔진까지 돌린다
 * (0.7초). 회원 화면은 프로필·취업 프로필·진단 결과·이력서 요약만 쓰므로 그것만 병렬로 읽는다.
 */
export async function getMyPageDetail(userId: string, fallbackIdentity?: FallbackIdentity): Promise<MyPageDetail | null> {
  const [profileRow, careerProfile, assessmentResults, activities] = await Promise.all([
    getProfileRepository().findById(userId),
    findCareerProfileByUserId(userId),
    getAssessmentResultRepository().findAll({ userId }),
    activityEventLogger.getEventsByUser(userId),
  ]);
  const profile = profileRow ?? buildFallbackProfile(fallbackIdentity);
  if (!profile) return null;
  const resumeSummary = await buildUserResumeSummary(userId, activities);
  return {
    profile,
    careerProfile: careerProfile ?? undefined,
    assessmentResults: [...assessmentResults].sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1)),
    resumeSummary,
  };
}

export async function getUserCrmDetail(
  userId: string,
  fallbackIdentity?: FallbackIdentity,
): Promise<UserCrmDetail | null> {
  await ensureActivitySeed();

  const profile = (await getProfileRepository().findById(userId)) ?? buildFallbackProfile(fallbackIdentity);
  if (!profile) return null;

  const careerProfile = (await findCareerProfileByUserId(userId)) ?? undefined;
  // 이 회원 리드만 읽는다. 전체를 읽어 찾으면 PostgREST 1000행 밖의 회원은 리드가 없는 것처럼 보인다(12-09 점검).
  const [lead] = await getLeadRepository().findAll({ userId });

  const contents = attachRecommendationRulesToAll(await listContents({ status: "published" }));
  // 전체 jobs findAll(6만+건)은 statement timeout을 유발한다 - 매칭에 쓸 후보군 500건만 가져온다.
  const jobs = careerProfile ? await getCandidateJobsForUser(userId) : [];
  // 맞는 지원금 후보는 DB 에서 좁혀 온다(게시 중 · 마감 안 지남 · 개인 대상 · 회원 지역/전국 · 맞출 조건이 하나라도 겹침).
  // 예전에는 전체 1만여 건 findAll 이 1000건에서 잘려 그 안에서만 골랐고 마감된 것도 섞였다(12-09 점검).
  const supports = careerProfile ? await getSupportProgramRepository().findMatchCandidates(careerProfile) : [];
  // 상담 이력 조회가 실패해도 회원 상세의 나머지는 보이게 한다.
  let consultationsError = false;
  const consultations = await getConsultationRepository()
    .findAll({ userId })
    .catch((e) => {
      console.error("[user-crm] consultations failed", e);
      consultationsError = true;
      return [];
    });
  const assessmentResults = (await getAssessmentResultRepository().findAll({ userId })).sort((a, b) =>
    a.completedAt < b.completedAt ? 1 : -1,
  );

  const contentMatches = careerProfile
    ? matchingEngine.matchContentsForProfile(careerProfile, contents, 5)
    : [];
  const jobMatches = careerProfile
    ? matchingEngine.matchJobsForProfile(careerProfile, jobs, 5)
    : [];
  const supportMatches = careerProfile
    ? matchingEngine.matchSupportProgramsForProfile(careerProfile, supports, 5)
    : [];

  const titleByContent = new Map(contents.map((c) => [c.id, c.title]));
  const titleByJob = new Map(jobs.map((j) => [j.id, j.title]));
  const titleBySupport = new Map(supports.map((s) => [s.id, s.title]));

  const jobBehavior = await getUserJobBehaviorSummary(userId);
  const supportBehavior = await getUserSupportBehaviorSummary(userId);

  const persistedActivities = await activityEventLogger.getEventsByUser(userId);
  const allActivities = [
    ...persistedActivities,
    ...(isSupabaseMode() ? [] : mockActivityEvents.filter((e) => e.userId === userId)),
  ].sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1));
  const activities = allActivities.slice(0, 30);
  const resumeSummary = await buildUserResumeSummary(userId, allActivities);
  const careerGapSummaries = await listCareerGapSummariesForUser(userId, 3);

  return {
    profile,
    careerProfile,
    lead,
    acquisition: (await getUserAcquisitionRepository().findByUserId(userId)) ?? undefined,
    interestedJobs: (careerProfile?.desiredJobCategories ?? []).map((cat, i) => ({
      id: cat,
      label: mockJobRoles.find((r) => r.jobCategory === cat)?.name ?? cat,
      score: 10 - i,
      source: "ASSESSMENT",
    })),
    heldQualifications: (careerProfile?.heldQualifications ?? []).map((q, i) => ({
      id: `held-${i}`,
      label: q,
      source: "MANUAL",
    })),
    interestedQualifications: (careerProfile?.interestedQualifications ?? []).map((q, i) => ({
      id: `iq-${i}`,
      label: q,
      source: "AI_RECOMMENDATION",
    })),
    interestedContents: contentMatches.slice(0, 3).map((m) => ({
      id: m.targetId,
      label: titleByContent.get(m.targetId) ?? m.targetId,
      score: m.score,
      source: "AI_RECOMMENDATION",
    })),
    activities,
    activityLog: isSupabaseMode() ? await attachEntityTitles(allActivities.slice(0, 200)) : allActivities.slice(0, 200),
    uiEvents: await listUiEventsForUser(userId),
    recommendedContents: contentMatches.map((m) => ({
      id: m.targetId,
      title: titleByContent.get(m.targetId) ?? m.targetId,
      type: "CONTENT",
      score: m.score,
      grade: toGrade(m.score),
      reasons: m.reasons,
    })),
    recommendedJobs: jobMatches.map((m) => ({
      id: m.targetId,
      title: titleByJob.get(m.targetId) ?? m.targetId,
      type: "JOB",
      score: m.score,
      grade: toGrade(m.score),
      reasons: m.reasons,
    })),
    recommendedSupports: supportMatches.map((m) => ({
      id: m.targetId,
      title: titleBySupport.get(m.targetId) ?? m.targetId,
      type: "SUPPORT_PROGRAM",
      score: m.score,
      grade: toGrade(m.score),
      reasons: m.reasons,
    })),
    consultations,
    consultationsError,
    matchResults: [...contentMatches, ...jobMatches, ...supportMatches],
    assessmentResults,
    jobBehavior,
    supportBehavior,
    resumeSummary,
    careerGapSummaries,
    consents: await loadContactConsents(profile),
  };
}
