import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAlimtalkProvider, type JobAlertMessage } from "@/lib/alimtalk";
import { labelRegion, REGION_LABELS } from "@/lib/labels";
import { toJobCategoryPatterns } from "@/lib/jobs/job-category-groups";
import { normalizePhone } from "@/lib/utils/phone";
import { kstMidnightDaysAgo, kstToday } from "@/lib/utils/kst-time";
import { notifyOps } from "@/services/ops-alert.service";
import {
  acquireJobAlertRunLock,
  indexDeliveredLogs,
  JOB_ALERT_DELIVERED_STATUSES,
  readAllJobAlertRows,
  runJobAlertLoop,
  type JobAlertLockStore,
  type JobAlertJob,
  type JobAlertRunDeps,
  type JobAlertRunSummary,
  type JobAlertTarget,
} from "@/services/job-alert-run";
import type { Region } from "@/types";

/**
 * 거주지 근처 신규 채용공고 알림.
 *
 * 원칙
 * - 알림 설정에서 직접 동의(enabled + consented_at)한 회원에게만 보낸다.
 * - 회원당 하루 1건. 여러 건을 매일 쏘면 카카오가 광고성으로 재분류한다.
 * - 같은 공고는 두 번 보내지 않는다(job_alert_logs 의 sent 유니크 인덱스 + 보내기 전 'sending' 기록, job-alert-run.ts).
 * - 발송 채널은 lib/alimtalk 이 정한다. 알리고 키가 없으면 콘솔 채널로 기록만 남는다.
 */
export interface JobAlertSettings {
  enabled: boolean;
  region?: string;
  regionSigungu?: string;
  jobCategories: string[];
  consentedAt?: string;
  lastSentAt?: string;
}

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.job24.co.kr").replace(/\/$/, "");

/** 신규로 볼 공고의 창. 동기화가 새벽 3시, 발송이 10시라 하루치보다 조금 넉넉히 본다. */
const NEW_JOB_WINDOW_HOURS = 30;

export async function getJobAlertSettings(userId: string): Promise<JobAlertSettings> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { enabled: false, jobCategories: [] };
  const { data } = await admin
    .from("job_alert_settings")
    .select("enabled, region, region_sigungu, job_categories, consented_at, last_sent_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return { enabled: false, jobCategories: [] };
  return {
    enabled: Boolean(data.enabled),
    region: (data.region as string | null) ?? undefined,
    regionSigungu: (data.region_sigungu as string | null) ?? undefined,
    jobCategories: (data.job_categories as string[] | null) ?? [],
    consentedAt: (data.consented_at as string | null) ?? undefined,
    lastSentAt: (data.last_sent_at as string | null) ?? undefined,
  };
}

export async function saveJobAlertSettings(
  userId: string,
  input: { enabled: boolean; region?: string; regionSigungu?: string; jobCategories: string[] },
): Promise<void> {
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("저장소 설정이 없습니다.");
  const existing = await getJobAlertSettings(userId);
  // 동의 시각은 '켜는 순간'에만 찍고, 켜져 있는 동안 다른 설정을 바꿔도 유지한다.
  const consentedAt = input.enabled ? (existing.consentedAt ?? new Date().toISOString()) : null;
  const { error } = await admin.from("job_alert_settings").upsert(
    {
      user_id: userId,
      enabled: input.enabled,
      region: input.region || null,
      region_sigungu: input.regionSigungu || null,
      job_categories: input.jobCategories,
      consented_at: consentedAt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
}

/** 지원한 뒤 "카카오톡 공고 알림도 받으시겠어요?"에 쓸 값. 받을 수 없거나 이미 켠 회원이면 null */
export interface JobAlertOffer {
  region: string;
  regionLabel: string;
  regionSigungu?: string;
  jobCategories: string[];
}

/**
 * 공고 알림을 권할지 · 무엇으로 켤지. 이미 켰거나 · 알림톡을 받을 휴대폰 번호가 없으면(크론이 profiles.phone 으로 보낸다) 권하지 않는다.
 * 지역은 저장된 알림 지역 → 희망 조건 지역 → 지금 본 공고의 지역 순(전국은 빼고).
 */
export async function getJobAlertOffer(userId: string, fallbackRegion?: string | null): Promise<JobAlertOffer | null> {
  const admin = createAdminSupabaseClient();
  if (!admin) return null;
  const [settings, profile, career] = await Promise.all([
    getJobAlertSettings(userId),
    admin.from("profiles").select("phone").eq("id", userId).maybeSingle(),
    admin.from("career_profiles").select("region").eq("user_id", userId).maybeSingle(),
  ]);
  if (settings.enabled) return null;
  if (!normalizePhone((profile.data as { phone?: string | null } | null)?.phone)) return null;
  // 17개 지역 코드만 받는다(옛 값이면 문구가 깨지고 크론도 못 찾는다). 예전에 "전국"으로 저장한 사람은 그대로 전국(Opus 리뷰)
  const known = (r?: string | null): string | undefined => (r && Object.hasOwn(REGION_LABELS, r) ? r : undefined);
  const saved = settings.region === "all" ? "all" : known(settings.region);
  const region = saved ?? known((career.data as { region?: string | null } | null)?.region) ?? known(fallbackRegion);
  if (!region) return null;
  return {
    region,
    regionLabel: region === "all" ? "전국" : labelRegion(region as Region),
    // 저장된 시군구는 같은 지역일 때만 이어 쓴다
    regionSigungu: settings.region === region ? settings.regionSigungu : undefined,
    jobCategories: settings.jobCategories,
  };
}

/** 지역별 시군구 목록. 공고가 실제로 있는 시군구만 보여준다. */
export async function listSigunguForRegion(region: string): Promise<string[]> {
  const admin = createAdminSupabaseClient();
  if (!admin || !region || region === "all") return [];
  // DB 함수(list_job_sigungu)로 distinct 를 뽑는다. 공고 1,000건만 훑던 방식은 구가 빠졌다.
  const { data } = await admin.rpc("list_job_sigungu", { p_region: region });
  return ((data ?? []) as { sigungu: string }[]).map((r) => r.sigungu);
}

/** 기록 줄로 "이미 보낸 공고"를 볼 기간. 후보 공고는 최근 30시간에 들어온 것뿐이라 2주면 넉넉하다(표 전체를 읽지 않게). */
const DELIVERED_LOOKBACK_DAYS = 14;

/** 크론 maxDuration 300초 안에서 새 회원을 시작하는 마감(알리고 10초 시간 초과 · 기록 쓰기 여유를 남긴다). */
const RUN_BUDGET_MS = 240_000;

export type DailyJobAlertSummary = JobAlertRunSummary;

/**
 * 매일 10시(KST) 크론이 호출한다. 동의한 회원마다 새 공고 1건을 골라 보낸다.
 * dryRun 이면 고르기까지만 하고 발송·기록은 하지 않는다 (어드민 미리보기용).
 * 순서 · 중복 방지 규칙은 job-alert-run.ts(runJobAlertLoop) 에 있다.
 */
export async function runDailyJobAlerts(options: { dryRun?: boolean; budgetMs?: number } = {}): Promise<DailyJobAlertSummary> {
  const startedAt = Date.now();
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("저장소 설정이 없습니다.");
  // 미리보기(dryRun)는 보내지도 쓰지도 않으므로 잠금이 필요 없다.
  if (options.dryRun) return runDailyJobAlertsLocked(admin, options, startedAt);

  // 같은 날 두 실행이 겹치지 않게 잠근다(0117). 설정 · 기록을 읽기 전에 잡아야 겹친 실행이 같은 회원을 고르지 않는다.
  const store = jobAlertLockStore(admin);
  const kstDate = kstToday();
  const runId = randomUUID();
  const lock = await acquireJobAlertRunLock(store, { kstDate, runId, now: startedAt });
  if (lock.status === "busy") {
    const since = lock.startedAt ? ` (${lock.startedAt} 시작)` : "";
    console.warn(`[job-alert] 다른 실행이 돌고 있어 건너뜀${since}`);
    return { ...emptySummary(), lockSkipped: `다른 실행 중${since}` };
  }
  if (lock.status === "no_table") {
    console.warn("[job-alert] 실행 잠금 표(job_alert_run_locks, 0117)가 없어 잠금 없이 진행 — 마이그레이션 적용 필요");
  }
  try {
    return await runDailyJobAlertsLocked(admin, options, startedAt);
  } finally {
    if (lock.status === "acquired") {
      const released = await store.release(kstDate, runId).catch((e: unknown) => ({ error: { message: String(e) } }));
      // 못 풀면 같은 날 다시 돌릴 때 10분을 기다려야 할 뿐(죽은 실행으로 보고 가져온다)
      if (released.error) console.warn("[job-alert] 실행 잠금 풀기 실패", released.error.message);
    }
  }
}

/** 잠금 표 읽기 · 쓰기(서버 service_role). 오류 코드는 그대로 넘긴다(23505 · 42P01 · PGRST205 판단). */
function jobAlertLockStore(admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>): JobAlertLockStore {
  const err = (e: { code?: string; message: string } | null) => (e ? { code: e.code, message: e.message } : null);
  return {
    insert: async (kstDate, runId, startedAtIso) => {
      const { error } = await admin.from("job_alert_run_locks").insert({ kst_date: kstDate, run_id: runId, started_at: startedAtIso });
      return { error: err(error) };
    },
    read: async (kstDate) => {
      const { data, error } = await admin.from("job_alert_run_locks").select("started_at").eq("kst_date", kstDate).maybeSingle();
      return { startedAt: (data as { started_at: string } | null)?.started_at ?? null, error: err(error) };
    },
    takeOver: async (kstDate, runId, startedAtIso, staleBeforeIso) => {
      const { data, error } = await admin
        .from("job_alert_run_locks")
        .update({ run_id: runId, started_at: startedAtIso })
        .eq("kst_date", kstDate)
        .lt("started_at", staleBeforeIso)
        .select("kst_date");
      return { updated: data?.length ?? 0, error: err(error) };
    },
    release: async (kstDate, runId) => {
      const { error } = await admin.from("job_alert_run_locks").delete().eq("kst_date", kstDate).eq("run_id", runId);
      return { error: err(error) };
    },
  };
}

function emptySummary(): DailyJobAlertSummary {
  return {
    candidates: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    duplicates: 0,
    alreadyDone: 0,
    logErrors: 0,
    stoppedEarly: false,
    remaining: 0,
    channel: "-",
  };
}

async function runDailyJobAlertsLocked(
  admin: NonNullable<ReturnType<typeof createAdminSupabaseClient>>,
  options: { dryRun?: boolean; budgetMs?: number },
  startedAt: number,
): Promise<DailyJobAlertSummary> {
  const provider = getAlimtalkProvider();

  // 설정 · 기록은 1,000줄에서 잘리지 않게 끝까지 읽는다. 못 읽으면 던진다(일부만 읽고 보내면 중복 발송).
  const settings = await readAllJobAlertRows<{
    user_id: string;
    region: string | null;
    region_sigungu: string | null;
    job_categories: string[] | null;
    last_sent_at: string | null;
  }>("job-alert.settings", (from, to) =>
    admin
      .from("job_alert_settings")
      .select("user_id, region, region_sigungu, job_categories, last_sent_at")
      .eq("enabled", true)
      .not("consented_at", "is", null)
      .not("region", "is", null)
      .order("user_id", { ascending: true })
      .range(from, to),
  ).catch((e: Error) => {
    throw new Error(`공고 알림 설정을 읽지 못했습니다: ${e.message}`);
  });
  const targets: JobAlertTarget[] = settings.map((t) => ({
    userId: String(t.user_id),
    region: String(t.region),
    regionSigungu: t.region_sigungu ?? null,
    categoryPatterns: toJobCategoryPatterns(t.job_categories ?? []),
    lastSentAt: t.last_sent_at ?? null,
  }));
  if (targets.length === 0) return runJobAlertLoop({ ...emptyDeps(), targets }, options);

  const today = kstToday();
  const lookback = new Date(Date.now() - DELIVERED_LOOKBACK_DAYS * 86_400_000).toISOString();
  // 회원 id 를 in() 으로 다 붙이면 주소가 너무 길어진다 → 기간으로 자르고 메모리에서 회원을 맞춘다.
  const deliveredLogs = await readAllJobAlertRows<{ user_id: string; job_id: string | null; status: string; created_at: string }>("job-alert.logs", (from, to) =>
    admin
      .from("job_alert_logs")
      .select("user_id, job_id, status, created_at")
      .in("status", [...JOB_ALERT_DELIVERED_STATUSES])
      .gte("created_at", lookback)
      .order("id", { ascending: true })
      .range(from, to),
  ).catch((e: Error) => {
    throw new Error(`공고 알림 기록을 읽지 못했습니다: ${e.message}`);
  });
  const { deliveredJobsByUser, handledToday } = indexDeliveredLogs(deliveredLogs, today);

  const profiles = new Map<string, { name: string | null; phone: string | null }>();
  const userIds = targets.map((t) => t.userId);
  for (let i = 0; i < userIds.length; i += 200) {
    const { data, error } = await admin.from("profiles").select("id, name, phone").in("id", userIds.slice(i, i + 200));
    if (error) throw new Error(`회원 정보를 읽지 못했습니다: ${error.message}`);
    for (const p of data ?? []) profiles.set(String(p.id), { name: (p.name as string | null) ?? null, phone: (p.phone as string | null) ?? null });
  }

  // 회원이 차단한 사장님(user_blocked_businesses, 0120)의 공고는 보내지 않는다. 표 전체를 나눠 읽어 메모리에서 회원을 맞춘다.
  const blockedRows = await readAllJobAlertRows<{ user_id: string; business_id: string }>("job-alert.blocked", (from, to) =>
    admin
      .from("user_blocked_businesses")
      .select("user_id, business_id")
      .order("user_id", { ascending: true })
      .order("business_id", { ascending: true })
      .range(from, to),
  ).catch((e: Error) => {
    // 못 읽어도 알림 전체를 멈추지는 않는다(차단 거르기만 빠짐 — 로그로 남긴다).
    console.error("[job-alert] 차단한 사장님 목록 읽기 실패", e.message);
    return [] as { user_id: string; business_id: string }[];
  });
  const blockedBusinessesByUser = new Map<string, Set<string>>();
  for (const r of blockedRows) {
    const set = blockedBusinessesByUser.get(r.user_id) ?? new Set<string>();
    set.add(r.business_id);
    blockedBusinessesByUser.set(r.user_id, set);
  }

  const since = new Date(Date.now() - NEW_JOB_WINDOW_HOURS * 3600 * 1000).toISOString();
  const postedSince = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  // 지역별로 한 번만 조회해 회원들끼리 나눠 쓴다. 조회 실패는 캐시하지 않고 던진다(그 회원은 "공고 조회 실패").
  const jobsByRegion = new Map<string, JobAlertJob[]>();
  async function jobsFor(region: string): Promise<JobAlertJob[]> {
    const cached = jobsByRegion.get(region);
    if (cached) return cached;
    // "all"(전국)이면 지역 조건 없이 최신 공고를 본다.
    let q = admin!
      .from("jobs")
      .select("id, title, company_name, region, region_sigungu, job_category, apply_deadline, created_at, employer_business_id")
      .eq("is_active", true);
    if (region !== "all") q = q.eq("region", region);
    const { data, error } = await q
      .gte("created_at", since)
      // 우리 DB 에 새로 들어왔어도 오래전에 올라온 공고(예: 사회복지시설 공고를 처음 받는 날의 상시 모집)는 "새 공고"가 아니다.
      .gte("posted_at", postedSince)
      // 들어온 시각이 아니라 올라온 시각 순 — 늦게 동기화되는 출처가 늘 앞자리를 차지하지 않게.
      .order("posted_at", { ascending: false })
      // posted_at 은 날짜만 있어 같은 날 공고끼리는 순서가 매번 달라진다 — 들어온 순으로 한 번 더 정렬.
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) {
      console.error("[job-alert] 공고 조회 실패", region, error.message);
      throw new Error(error.message);
    }
    const rows = (data ?? []) as JobAlertJob[];
    jobsByRegion.set(region, rows);
    return rows;
  }

  return runJobAlertLoop(
    {
      targets,
      profiles,
      deliveredJobsByUser,
      handledToday,
      blockedBusinessesByUser,
      today,
      normalizePhone: (raw) => normalizePhone(raw ?? undefined) ?? null,
      jobsFor,
      buildPayload: (pick, memberName) => ({
        memberName,
        jobId: pick.id,
        jobTitle: pick.title,
        companyName: pick.company_name,
        regionLabel: [labelRegion(pick.region as Region), pick.region_sigungu].filter(Boolean).join(" "),
        deadlineLabel: pick.apply_deadline ? pick.apply_deadline.slice(0, 10) : "상시채용",
        detailUrl: `${SITE_URL}/jobs/${pick.id}`,
        settingsUrl: `${SITE_URL}/mypage`,
      }),
      send: (phone, payload) => provider.sendJobAlert({ phone, ...(payload as Omit<JobAlertMessage, "phone">) }),
      claim: async (row) => {
        const { data, error } = await admin.from("job_alert_logs").insert(row).select("id").single();
        if (error || !data) {
          console.error("[job-alert] 발송 전 기록 실패", error?.message);
          return { error: error?.message ?? "기록 id 없음" };
        }
        return { id: String(data.id) };
      },
      finish: async (id, patch) => {
        const { error } = await admin.from("job_alert_logs").update(patch).eq("id", id);
        // 23505(sent 유니크)는 job-alert-run 이 중복 건너뜀으로 바꿔 다시 기록한다 — 오류 코드를 함께 넘긴다.
        if (error) console.error("[job-alert] 발송 결과 기록 실패", error.code, error.message);
        return { error: error?.message, code: error?.code };
      },
      logSkip: async (row) => {
        const { error } = await admin.from("job_alert_logs").insert(row);
        if (error) console.error("[job-alert] 건너뜀 기록 실패", error.message);
        return { error: error?.message };
      },
      markSent: async (userId) => {
        const { error } = await admin.from("job_alert_settings").update({ last_sent_at: new Date().toISOString() }).eq("user_id", userId);
        if (error) console.error("[job-alert] last_sent_at 기록 실패", error.message);
        return { error: error?.message };
      },
      notifyOps,
      now: Date.now,
    },
    { dryRun: options.dryRun, deadline: startedAt + (options.budgetMs ?? RUN_BUDGET_MS) },
  );
}

/** 대상이 없을 때 쓰는 빈 의존성(아무것도 부르지 않는다). */
function emptyDeps(): JobAlertRunDeps {
  const none = async () => ({ error: "unused" });
  return {
    targets: [],
    profiles: new Map(),
    deliveredJobsByUser: new Map(),
    handledToday: new Set(),
    today: kstToday(),
    normalizePhone: () => null,
    jobsFor: async () => [],
    buildPayload: () => ({}),
    send: async () => ({ channel: "-", templateCode: "", ok: false }),
    claim: none,
    finish: none,
    logSkip: none,
    markSent: none,
    notifyOps: async () => undefined,
    now: Date.now,
  };
}

/** 어드민용: 최근 발송 기록. */
export interface JobAlertLogRow {
  id: string;
  createdAt: string;
  userName: string;
  phone?: string;
  jobTitle?: string;
  channel: string;
  status: string;
  reason?: string;
}

export async function listRecentJobAlertLogs(limit = 200): Promise<JobAlertLogRow[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) return [];
  const { data } = await admin
    .from("job_alert_logs")
    .select("id, user_id, channel, status, reason, payload, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  const rows = data ?? [];
  const userIds = [...new Set(rows.map((r) => String(r.user_id)))];
  const { data: profiles } = userIds.length
    ? await admin.from("profiles").select("id, name").in("id", userIds)
    : { data: [] };
  const nameById = new Map((profiles ?? []).map((p) => [String(p.id), String(p.name ?? "")]));
  return rows.map((r) => {
    const payload = (r.payload as Record<string, unknown> | null) ?? {};
    return {
      id: String(r.id),
      createdAt: String(r.created_at),
      userName: nameById.get(String(r.user_id)) || "(탈퇴/미상)",
      phone: typeof payload.phone === "string" ? payload.phone : undefined,
      jobTitle: typeof payload.jobTitle === "string" ? payload.jobTitle : undefined,
      channel: String(r.channel),
      status: String(r.status),
      reason: (r.reason as string | null) ?? undefined,
    };
  });
}

/**
 * 마이페이지 "알림 모두 받기" 줄에 적을 숫자: 이 조건으로 최근 일주일 동안 올라온 새 공고 수.
 * 켜면 받을 공고와 맞게 매일 발송(runDailyJobAlerts)과 같은 기준으로 센다 - 시도(전국이면 전체) · 직종 앞자리 · 올라온 날짜 7일.
 * 시군구를 골랐으면 그 안에서만 센다(줄에 시군구 이름까지 적으므로).
 */
export async function countRecentJobsForAlert(input: {
  region?: string;
  regionSigungu?: string;
  jobCategories: string[];
}): Promise<number> {
  const admin = createAdminSupabaseClient();
  if (!admin || !input.region) return 0;
  const postedSince = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  let q = admin.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true).gte("posted_at", postedSince);
  if (input.region !== "all") {
    q = q.eq("region", input.region);
    if (input.regionSigungu) q = q.eq("region_sigungu", input.regionSigungu);
  }
  const patterns = toJobCategoryPatterns(input.jobCategories);
  if (patterns.length > 0) q = q.or(patterns.map((p) => `job_category.like.${p}%`).join(","));
  const { count, error } = await q;
  return error ? 0 : (count ?? 0);
}

/**
 * 어드민 "오늘" 숫자. 최근 200줄에서 세면 하루 200명이 넘을 때 틀리므로 DB 에서 센다(한국 날짜 0시부터).
 * accepted: 알리고가 접수한 수(sent) — 카카오 도착 · 문자 대체 여부는 알리고 결과 조회 전엔 모른다.
 */
export async function countTodayJobAlertLogs(): Promise<{ accepted: number; failed: number; skipped: number; unknown: number } | null> {
  const admin = createAdminSupabaseClient();
  if (!admin) return null;
  const since = kstMidnightDaysAgo(0).toISOString();
  const count = async (statuses: string[]) => {
    const { count, error } = await admin
      .from("job_alert_logs")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since)
      .in("status", statuses);
    if (error) throw new Error(error.message);
    return count ?? 0;
  };
  try {
    const [accepted, failed, skipped, unknown] = await Promise.all([
      count(["sent"]),
      count(["failed"]),
      count(["skipped"]),
      count(["sending", "unknown"]),
    ]);
    return { accepted, failed, skipped, unknown };
  } catch (error) {
    console.error("[job-alert] 오늘 건수 조회 실패", error);
    return null;
  }
}

export async function countJobAlertSubscribers(): Promise<number> {
  const admin = createAdminSupabaseClient();
  if (!admin) return 0;
  const { count } = await admin
    .from("job_alert_settings")
    .select("user_id", { count: "exact", head: true })
    .eq("enabled", true);
  return count ?? 0;
}

/** 회원 본인이 최근 받은 공고 알림. 마이페이지 공고 알림 카드 아래에 보여준다. */
export interface MyJobAlertRow {
  sentAt: string;
  jobId?: string;
  jobTitle?: string;
  companyName?: string;
  status: string;
  channel: string;
}

export async function listMyJobAlerts(userId: string, limit = 5): Promise<MyJobAlertRow[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) return [];
  const { data } = await admin
    .from("job_alert_logs")
    .select("created_at, job_id, status, channel, payload")
    .eq("user_id", userId)
    .in("status", ["sent", "failed"])
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map((r) => {
    const payload = (r.payload as Record<string, unknown> | null) ?? {};
    return {
      sentAt: String(r.created_at),
      jobId: (r.job_id as string | null) ?? undefined,
      jobTitle: typeof payload.jobTitle === "string" ? payload.jobTitle : undefined,
      companyName: typeof payload.companyName === "string" ? payload.companyName : undefined,
      status: String(r.status),
      channel: String(r.channel),
    };
  });
}
