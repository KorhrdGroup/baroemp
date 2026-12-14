import "server-only";
import { cookies } from "next/headers";
import { POINT_NOTE_COOKIE, parsePointNotes, serializePointNotes } from "@/lib/points/point-note";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { ADMIN_POINT_LABELS, POINT_NAME } from "@/lib/points/labels";
import { POINT_USE_REASONS, pointUseLedgerLabel } from "@/lib/points/use-places";
import { loadPointUseRequestsByIds } from "@/services/point-use.service";
import { mockPointAmounts, mockPointsBadge, mockPointsOn, mockPointsSummary, mockWelcomePointAmount } from "@/mocks/points.mock";

/*
  한평생 교육포인트 (설계안 v2.2, DB 0084_points).
  - 휴대폰 문자 인증을 마친 회원만 적립한다(point_phones). 인증 전 활동은 "받을 수 있는 포인트"로 보여 주고,
    인증하는 순간 syncOneTimePoints 가 한꺼번에 지급한다.
  - 지급은 DB 함수 grant_points 하나로만 한다(중복 · 1회성 · 하루/월 한도를 DB 안에서 한 번에 확인. 보유 상한은 0089 에서 없앰).
  - 포인트 적립 실패가 본래 기능(진단 · 이력서 · 지원 표시)을 막으면 안 되므로, 훅에서 부르는 함수는 오류를 삼킨다.
*/

export type PointReason =
  | "phone_verified"
  | "profile"
  | "assessment"
  | "resume"
  | "first_apply"
  | "apply"
  | "attendance"
  | "attendance_first_week"
  | "job_success";

export interface PointRule {
  reason: PointReason;
  label: string;
  amount: number;
  enabled: boolean;
}

export interface PointLedgerRow {
  id: string;
  amount: number;
  reason: string;
  label: string;
  remaining: number;
  expiresAt: string | null;
  createdAt: string;
}

/**
 * "받을 수 있는 교육포인트" 한 줄(앱 내 교육포인트 화면의 목록).
 * todo = 아직 안 함, waiting = 했지만 휴대폰 인증 전이라 아직 못 받음, done = 받음(출석은 오늘 받음), repeat = 할 때마다 받음(지원).
 */
export interface PointMission {
  reason: PointReason;
  label: string;
  amount: number;
  state: "todo" | "waiting" | "done" | "repeat";
}

/** 목록에 올리는 순서. 첫 주 출석(출석의 금액만 다른 꼴) · 꺼 둔 규칙은 올리지 않는다. */
const MISSION_ORDER: PointReason[] = ["phone_verified", "profile", "assessment", "resume", "first_apply", "apply", "attendance"];

export interface PointsSummary {
  verified: boolean;
  /** 인증한 번호 끝 4자리(화면 표시용). */
  phoneTail?: string;
  balance: number;
  /** 30일 안에 사라질 포인트. */
  expiringSoon: number;
  /** 인증 전: 지금 인증하면 바로 받을 포인트(가입 축하 + 이미 한 활동). */
  pendingIfVerified: number;
  pendingItems: { label: string; amount: number }[];
  history: PointLedgerRow[];
  rules: PointRule[];
  /** 받을 수 있는 포인트 목록(켜 둔 규칙만). */
  missions: PointMission[];
}

/** 할인 단계(설계안 2장): 민간자격증 발급비 절반 최대 5만 · 학점은행제 최대 10만. */
export const POINT_GOALS = [
  { amount: 50000, label: "민간자격증 발급비 절반 할인" },
  { amount: 100000, label: "학점은행제 수강료 10만 원 할인" },
] as const;

/** 인증 전에 했어도 인정하는 1회성 활동. 첫 지원 보너스는 실제로 지원 포인트(마감 전 공고)가 들어갈 때만 준다. */
const ONE_TIME_ORDER: PointReason[] = ["profile", "assessment", "resume"];

function admin() {
  const client = createAdminSupabaseClient();
  if (!client) throw new Error("DB 연결이 없습니다.");
  return client;
}

async function loadRules(): Promise<PointRule[]> {
  const { data, error } = await admin().from("point_rules").select("reason, label, amount, enabled").order("sort");
  if (error) throw new Error(`${POINT_NAME} 규칙 조회 실패: ${error.message}`);
  return (data ?? []) as PointRule[];
}

/**
 * 출석이 "첫 주 금액"인가 — 번호가 처음 인증된 때(탈퇴 뒤 재가입이면 예전 인증 시각)부터 7일 안. DB grant_points 와 같은 계산.
 * 아직 인증 전이면 true(인증하면 첫 주 금액부터 받는다). 앱 홈 출석 카드 · 포인트 받는 방법 목록이 같이 쓴다.
 */
export async function attendanceFirstWeek(userId: string, phone?: { phone: string; verified_at: string } | null): Promise<boolean> {
  const db = admin();
  let p = phone;
  if (p === undefined) {
    const { data } = await db.from("point_phones").select("phone, verified_at").eq("user_id", userId).maybeSingle();
    p = (data as { phone: string; verified_at: string } | null) ?? null;
  }
  if (!p) return true;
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
  return first > Date.now() - 7 * 24 * 60 * 60 * 1000;
}

/** 이미 한 1회성 활동(인증 전에 했어도 인정). */
async function doneOneTimeReasons(userId: string): Promise<Set<PointReason>> {
  const db = admin();
  const [profile, assessment, resume] = await Promise.all([
    db
      .from("career_profiles")
      .select(
        "employment_status, preferred_region, desired_job_categories, desired_work_types, desired_salary_min, desired_salary_max, desired_start_timing",
      )
      .eq("user_id", userId)
      .maybeSingle(),
    db.from("assessment_results").select("id", { count: "exact", head: true }).eq("user_id", userId),
    db.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "completed"),
  ]);
  const done = new Set<PointReason>();
  const p = profile.data as Record<string, unknown> | null;
  // 마이페이지 1단계(희망 조건)와 같은 기준: 값이 하나라도 있어야 채운 것.
  if (
    p &&
    (p.employment_status ||
      p.preferred_region ||
      (Array.isArray(p.desired_job_categories) && p.desired_job_categories.length) ||
      (Array.isArray(p.desired_work_types) && p.desired_work_types.length) ||
      p.desired_salary_min ||
      p.desired_salary_max ||
      p.desired_start_timing)
  ) {
    done.add("profile");
  }
  if ((assessment.count ?? 0) > 0) done.add("assessment");
  if ((resume.count ?? 0) > 0) done.add("resume");
  return done;
}

/** 적립 1건. 준 포인트(0 = 안 줌). 실패해도 던지지 않는다. */
export async function grantPoints(userId: string, reason: PointReason, ref = ""): Promise<number> {
  try {
    const { data, error } = await admin().rpc("grant_points", { p_user: userId, p_reason: reason, p_ref: ref });
    if (error) {
      console.error("[points] 적립 실패", reason, error.message);
      return 0;
    }
    return Number(data ?? 0);
  } catch (error) {
    console.error("[points] 적립 실패", reason, error);
    return 0;
  }
}

/**
 * 쌓인 포인트를 다음 화면에서 알리게 쪽지(쿠키)를 남긴다(lib/points/point-note). 서버 액션 · 라우트에서만 쓸 수 있고,
 * 화면을 그리는 중에는 쿠키를 못 쓰므로 조용히 넘어간다(알림만 빠지고 적립은 그대로).
 */
export async function notePointsEarned(amount: number, label: string): Promise<void> {
  if (!(amount > 0)) return;
  try {
    // 포인트를 숨긴 곳(웹 기본)에는 읽을 화면이 없다 — 남기지 않는다(서버 액션에서 쿠키를 쓰면 화면을 한 번 더 그려 보낸다, Opus 리뷰)
    if (!(await pointsVisible())) return;
    const jar = await cookies();
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const notes = [...parsePointNotes(jar.get(POINT_NOTE_COOKIE)?.value), { id, amount, label }];
    jar.set(POINT_NOTE_COOKIE, serializePointNotes(notes), {
      path: "/",
      maxAge: 600,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  } catch {
    // 렌더 중 호출 등 — 알림만 빠진다
  }
}

/** 1회성 활동의 알림 이름(포인트 화면의 미션 이름과 같게) */
const ONE_TIME_NOTE_LABEL: Partial<Record<PointReason, string>> = {
  profile: "희망 조건 입력",
  assessment: "직업진단 완료",
  resume: "이력서 등록",
};

/**
 * 이미 한 1회성 활동을 모두 적립(인증 직후 · 각 활동 직후). 준 포인트 합계.
 * note: 쌓였으면 다음 화면에서 알림이 뜨게 쪽지를 남긴다(화면이 금액을 직접 받아 알리는 곳은 끈다 — 두 번 뜨지 않게).
 */
export async function syncOneTimePoints(userId: string, options: { note?: boolean } = {}): Promise<number> {
  try {
    // 미인증 회원이면 조회 없이 끝낸다(진단 · 이력서 저장을 늦추지 않게).
    if (!(await isPointPhoneVerified(userId))) return 0;
    const done = await doneOneTimeReasons(userId);
    let total = 0;
    const labels: string[] = [];
    for (const reason of ONE_TIME_ORDER) {
      if (!done.has(reason)) continue;
      const granted = await grantPoints(userId, reason);
      total += granted;
      if (granted > 0) labels.push(ONE_TIME_NOTE_LABEL[reason] ?? POINT_NAME);
    }
    if (options.note && total > 0) await notePointsEarned(total, labels.join(" · "));
    return total;
  } catch (error) {
    console.error("[points] 1회성 적립 동기화 실패", error);
    return 0;
  }
}

export async function isPointPhoneVerified(userId: string): Promise<boolean> {
  const { data } = await admin().from("point_phones").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
}

/** 인증한 번호를 포인트 계정에 등록하고 가입 축하 + 이미 한 활동을 지급. */
export async function registerPointPhone(
  userId: string,
  phone: string,
  options: { note?: boolean } = {},
): Promise<{ ok: true; granted: number } | { ok: false; error: string }> {
  const { data, error } = await admin().rpc("register_point_phone", { p_user: userId, p_phone: phone });
  if (error) return { ok: false, error: "인증 정보를 저장하지 못했습니다. 잠시 후 다시 시도해주세요." };
  if (data === "taken") return { ok: false, error: "이미 다른 계정에서 인증한 번호입니다." };
  if (data === "too_soon") return { ok: false, error: "인증 번호는 30일에 한 번만 바꿀 수 있습니다." };
  const granted = (await grantPoints(userId, "phone_verified")) + (await syncOneTimePoints(userId));
  // 가입 때 바로 인증한 경우: 가입 액션은 다음 화면으로 넘어가기만 해서 알림을 띄울 곳이 없다 → 쪽지로(12-14)
  if (options.note) await notePointsEarned(granted, "가입 축하");
  return { ok: true, granted };
}

const SMS_PER_USER_PER_DAY = 5;

/**
 * 포인트 인증 문자를 보내도 되는지(보내기 전에): 이미 인증한 회원 · 다른 계정이 쓰는 번호 · 회원별 하루 한도.
 * 번호당 1시간 5회 한도는 phone-verification.service 가 따로 본다.
 */
export async function checkPointSmsAllowed(userId: string, phone: string): Promise<string | null> {
  const db = admin();
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const [mine, owner, sends] = await Promise.all([
    db.from("point_phones").select("phone").eq("user_id", userId).maybeSingle(),
    db.from("point_phones").select("user_id").eq("phone", phone).maybeSingle(),
    db.from("point_sms_sends").select("id", { count: "exact", head: true }).eq("user_id", userId).gte("sent_at", since),
  ]);
  const myPhone = (mine.data as { phone?: string } | null)?.phone;
  if (myPhone === phone) return "이미 인증한 번호예요.";
  const ownerId = (owner.data as { user_id?: string } | null)?.user_id;
  if (ownerId && ownerId !== userId) return "이미 다른 계정에서 인증한 번호입니다.";
  if ((sends.count ?? 0) >= SMS_PER_USER_PER_DAY) return "오늘 인증번호를 너무 많이 요청했어요. 내일 다시 시도해주세요.";
  return null;
}

export async function recordPointSmsSend(userId: string, phone: string): Promise<void> {
  await admin().from("point_sms_sends").insert({ user_id: userId, phone });
}

/** 오늘 출석(한국 날짜). 준 포인트(이미 했거나 미인증이면 0). */
export async function checkInToday(userId: string): Promise<number> {
  return grantPoints(userId, "attendance");
}

const KST_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" });

/**
 * "지원했어요" 표시 1건 적립: 게시 중 · 마감 전 공고만, 공고당 평생 1번, 하루 3 · 월 40건(DB에서 확인).
 * 지원 포인트가 실제로 들어간 첫 번째 때 첫 지원 보너스도 준다(마감 지난 공고로는 보너스도 없음).
 */
export async function grantApplyPoints(userId: string, jobId: string): Promise<number> {
  try {
    const { data: job } = await admin().from("jobs").select("apply_deadline, is_active, hidden_reason").eq("id", jobId).maybeSingle();
    const row = job as { apply_deadline?: string | null; is_active?: boolean; hidden_reason?: string | null } | null;
    // 숨긴 공고(신고 · 관리자 · 차단 · 확인 대기)는 주인 · 관리자 · 테스트 계정만 보므로 지원 포인트를 주지 않는다(12/10 Opus 점검)
    if (!row || row.is_active === false || row.hidden_reason) return 0;
    if (row.apply_deadline && row.apply_deadline.slice(0, 10) < KST_DATE.format(new Date())) return 0;
    const apply = await grantPoints(userId, "apply", jobId);
    if (apply === 0) return 0;
    return apply + (await grantPoints(userId, "first_apply"));
  } catch (error) {
    console.error("[points] 지원 적립 실패", error);
    return 0;
  }
}

export async function getPointsSummary(userId: string): Promise<PointsSummary> {
  // 로컬 미리보기(Mock Mode): 포인트 DB 가 없어 가짜 값으로 화면만 보여 준다(mocks/points.mock.ts). 운영에서는 타지 않는다
  if (mockPointsOn()) return mockPointsSummary();
  const db = admin();
  const [rules, phoneRow, ledger, balance] = await Promise.all([
    loadRules(),
    db.from("point_phones").select("phone, verified_at").eq("user_id", userId).maybeSingle(),
    db
      .from("point_ledger")
      .select("id, amount, reason, ref_key, remaining, expires_at, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    db.rpc("point_balance", { p_user: userId }),
  ]);
  const labelOf = new Map(rules.map((r) => [r.reason, r.label]));
  const verified = Boolean(phoneRow.data);
  const now = Date.now();
  const soon = now + 30 * 86_400_000;
  const rows = (ledger.data ?? []) as {
    id: string;
    amount: number;
    reason: string;
    ref_key: string | null;
    remaining: number;
    expires_at: string | null;
    created_at: string;
  }[];
  // 사용 신청 줄(0115): 잠근 줄 · 되돌린 줄의 이름을 신청 상태(신청 · 사용 완료 · 취소 되돌림)와 쓰는 곳으로. 못 읽으면 쓰는 곳 없이.
  const useIds = rows
    .filter((r) => r.reason === POINT_USE_REASONS.request || r.reason === POINT_USE_REASONS.cancel)
    .map((r) => r.ref_key ?? "");
  const useOf: Awaited<ReturnType<typeof loadPointUseRequestsByIds>> = useIds.length
    ? await loadPointUseRequestsByIds(userId, useIds).catch(() => new Map())
    : new Map();
  const expiringSoon = rows
    .filter((r) => r.remaining > 0 && r.expires_at && Date.parse(r.expires_at) > now && Date.parse(r.expires_at) <= soon)
    .reduce((s, r) => s + r.remaining, 0);

  let pendingItems: { label: string; amount: number }[] = [];
  const enabled = new Map(rules.filter((r) => r.enabled && r.amount > 0).map((r) => [r.reason, r]));
  // 인증 전: 이미 한 활동(인증하면 받는다). 인증 후: 이미 받은 1회성 포인트(내역 100줄 밖으로 밀렸어도 찾게 따로 읽는다. 못 읽으면 "아직"으로)
  const done = verified ? new Set<PointReason>() : await doneOneTimeReasons(userId);
  const earned = new Set<string>();
  if (verified) {
    const { data } = await db
      .from("point_ledger")
      .select("reason")
      .eq("user_id", userId)
      .gt("amount", 0)
      .in("reason", ["profile", "assessment", "resume", "first_apply"]);
    for (const r of (data ?? []) as { reason: string }[]) earned.add(r.reason);
  }
  const today = KST_DATE.format(new Date());
  const attendedToday = rows.some((r) => r.reason === "attendance" && r.amount > 0 && KST_DATE.format(new Date(r.created_at)) === today);
  const missionState = (reason: PointReason): PointMission["state"] => {
    if (reason === "phone_verified") return verified ? "done" : "todo";
    if (reason === "apply") return "repeat";
    if (reason === "attendance") return attendedToday ? "done" : "todo";
    if (earned.has(reason)) return "done";
    return done.has(reason) ? "waiting" : "todo";
  };
  // 출석은 인증 뒤 첫 7일이면 첫 주 금액(1,000P)으로 보인다 — 실제 적립(grant_points)과 같게(12-14 안드로이드 테스트: 200P 로 보임)
  const firstWeekRule = enabled.get("attendance_first_week");
  const attendanceAmount =
    enabled.has("attendance") && firstWeekRule && (await attendanceFirstWeek(userId, (phoneRow.data as { phone: string; verified_at: string } | null) ?? null).catch(() => false))
      ? firstWeekRule.amount
      : enabled.get("attendance")?.amount;
  const missions: PointMission[] = MISSION_ORDER.filter((r) => enabled.has(r)).map((reason) => ({
    reason,
    label: enabled.get(reason)!.label,
    amount: reason === "attendance" ? (attendanceAmount ?? enabled.get(reason)!.amount) : enabled.get(reason)!.amount,
    state: missionState(reason),
  }));
  if (!verified) {
    const welcome = enabled.get("phone_verified");
    pendingItems = [
      ...(welcome ? [{ label: welcome.label, amount: welcome.amount }] : []),
      ...ONE_TIME_ORDER.filter((r) => done.has(r) && enabled.has(r)).map((r) => ({
        label: enabled.get(r)!.label,
        amount: enabled.get(r)!.amount,
      })),
    ];
  }

  const phone = (phoneRow.data as { phone?: string } | null)?.phone;
  return {
    verified,
    phoneTail: phone ? phone.slice(-4) : undefined,
    balance: Number(balance.data ?? 0),
    expiringSoon,
    pendingIfVerified: pendingItems.reduce((s, i) => s + i.amount, 0),
    pendingItems,
    history: rows.map((r) => ({
      id: r.id,
      amount: r.amount,
      reason: r.reason,
      // 관리자 지급 · 차감 줄은 규칙표에 없다 → 회원에게는 "교육포인트 지급/차감"으로만 보인다(관리자가 적은 사유는 숨김).
      label:
        labelOf.get(r.reason as PointReason) ??
        ADMIN_POINT_LABELS[r.reason] ??
        pointUseLedgerLabel(r.reason, useOf.get(r.ref_key ?? "")?.place, useOf.get(r.ref_key ?? "")?.status) ??
        r.reason,
      remaining: r.remaining,
      expiresAt: r.expires_at,
      createdAt: r.created_at,
    })),
    rules,
    missions,
  };
}

/**
 * 휴대폰 인증(가입 축하)으로 주는 포인트. 홈 첫 화면의 "10,000P 받기" 카드가 쓴다. 꺼 두었거나 못 읽으면 null(카드를 두지 않는다).
 * 금액은 관리자가 바꿀 수 있어 화면에 숫자를 박지 않는다. 10분 기억(이 서버 안에서만).
 */
let welcomeMemo: { at: number; value: number | null } | null = null;
export async function getWelcomePointAmount(): Promise<number | null> {
  // 로컬 미리보기(Mock Mode): 포인트 DB 가 없어 가짜 값으로 화면만 보여 준다(mocks/points.mock.ts). 운영에서는 타지 않는다
  if (mockPointsOn()) return mockWelcomePointAmount();
  if (welcomeMemo && Date.now() - welcomeMemo.at < 10 * 60 * 1000) return welcomeMemo.value;
  try {
    const rule = (await loadRules()).find((r) => r.reason === "phone_verified" && r.enabled && r.amount > 0);
    welcomeMemo = { at: Date.now(), value: rule?.amount ?? null };
    return welcomeMemo.value;
  } catch {
    return null;
  }
}

/**
 * 활동별로 주는 포인트(켜져 있고 0보다 큰 규칙만). 홈 "다음 할 일" · 일자리 목록 직업진단 카드가 "끝내면 ○P"를 적을 때 쓴다(12/10 피드백).
 * 금액은 관리자가 바꿀 수 있어 화면에 숫자를 박지 않는다. 10분 기억(이 서버 안에서만). 못 읽으면 null(포인트 말을 적지 않는다).
 */
let amountsMemo: { at: number; value: Partial<Record<PointReason, number>> } | null = null;
export async function getPointAmounts(): Promise<Partial<Record<PointReason, number>> | null> {
  if (mockPointsOn()) return mockPointAmounts();
  if (amountsMemo && Date.now() - amountsMemo.at < 10 * 60 * 1000) return amountsMemo.value;
  try {
    const value: Partial<Record<PointReason, number>> = {};
    for (const r of await loadRules()) if (r.enabled && r.amount > 0) value[r.reason] = r.amount;
    amountsMemo = { at: Date.now(), value };
    return value;
  } catch {
    return null;
  }
}

/** 마이페이지 바로가기 카드용: 인증 여부와 잔액만. 실패하면 null(카드를 숨기지 않고 기본 문구). */
export async function getPointsBadge(userId: string): Promise<{ verified: boolean; balance: number } | null> {
  // 로컬 미리보기(Mock Mode): 포인트 DB 가 없어 가짜 값으로 화면만 보여 준다(mocks/points.mock.ts). 운영에서는 타지 않는다
  if (mockPointsOn()) return mockPointsBadge();
  try {
    const db = admin();
    const [phone, balance] = await Promise.all([
      db.from("point_phones").select("user_id").eq("user_id", userId).maybeSingle(),
      db.rpc("point_balance", { p_user: userId }),
    ]);
    return { verified: Boolean(phone.data), balance: Number(balance.data ?? 0) };
  } catch {
    return null;
  }
}
