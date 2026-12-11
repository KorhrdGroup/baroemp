// src/services/admin-reports.service.ts
import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/**
 * 관리자 > 신고 확인(12/11 스토어 검수: 앱이 "담당자가 24시간 안에 확인"을 약속한다 — 애플 1.2 · 구글 플레이 UGC · AI 생성 콘텐츠).
 * 세 가지 신고를 한 화면에서 본다. 표는 모두 서버(서비스 키)로만 읽고 쓴다.
 *  - job:       구직자가 사장님 공고를 신고(job_reports, 0114). 공고 숨김 · 복구는 관리자 > 사장님 공고에서
 *  - applicant: 사장님이 지원자를 신고(applicant_reports, 0126)
 *  - ai:        회원이 AI 결과(이력서 · 자기소개서)를 신고(ai_output_reports, 0125)
 * "처리했어요"는 handled_at · handled_by 만 채운다(공고를 숨기거나 회원을 막는 일은 각 관리 화면에서).
 */

export type ReportKind = "job" | "applicant" | "ai";
export const REPORT_KINDS: readonly ReportKind[] = ["job", "applicant", "ai"];

const TABLE: Record<ReportKind, string> = {
  job: "job_reports",
  applicant: "applicant_reports",
  ai: "ai_output_reports",
};

/** 한 종류에서 읽는 최대 줄 수 — 처리 전은 전부 보이게 넉넉히, 처리한 것은 최근 것만 */
const OPEN_LIMIT = 500;
const DONE_LIMIT = 100;

export interface AdminReportRow {
  id: string;
  kind: ReportKind;
  reason: string;
  detail: string | null;
  createdAt: string;
  handledAt: string | null;
  /** 신고한 회원 */
  reporterId: string | null;
  reporterName: string | null;
  /** 신고 대상(job: 공고 · applicant: 지원자 · ai: AI 기능 이름 키) */
  targetLabel: string | null;
  /** 신고 대상으로 가는 관리자 링크(없으면 null) */
  targetHref: string | null;
  /** applicant: 신고한 사장님의 상호 */
  businessName: string | null;
  /** ai: 신고한 AI 결과 글(앞 2,000자) */
  excerpt: string | null;
  /** job: 공고가 신고 누적으로 숨겨져 있음 — "처리했어요"로는 안 풀리고 사장님 공고에서 되살려야 한다 */
  hiddenByReports: boolean;
}

export interface AdminReportsView {
  rows: Record<ReportKind, AdminReportRow[]>;
  openCounts: Record<ReportKind, number>;
}

function db() {
  const c = createAdminSupabaseClient();
  if (!c) throw new Error("DB 연결이 없습니다.");
  return c;
}

type Raw = Record<string, unknown> & { id: string; reason: string; detail: string | null; created_at: string; handled_at: string | null; reporter_user_id: string | null };

/** 처리 전(오래된 것부터 — 24시간 약속) + 최근 처리한 것 */
async function readKind(kind: ReportKind, columns: string): Promise<{ rows: Raw[]; open: number }> {
  const c = db();
  const [open, done, count] = await Promise.all([
    c.from(TABLE[kind]).select(columns).is("handled_at", null).order("created_at", { ascending: true }).limit(OPEN_LIMIT),
    c.from(TABLE[kind]).select(columns).not("handled_at", "is", null).order("handled_at", { ascending: false }).limit(DONE_LIMIT),
    c.from(TABLE[kind]).select("id", { count: "exact", head: true }).is("handled_at", null),
  ]);
  if (open.error) throw open.error;
  if (done.error) throw done.error;
  if (count.error) throw count.error;
  return { rows: [...((open.data ?? []) as unknown as Raw[]), ...((done.data ?? []) as unknown as Raw[])], open: count.count ?? 0 };
}

async function nameMap(table: "profiles" | "jobs" | "employer_businesses", col: string, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter((v): v is string => typeof v === "string" && v.length > 0))];
  const out = new Map<string, string>();
  // 100개씩(주소 길이 제한 — employer-admin.service 의 CHUNK 와 같은 값)
  for (let i = 0; i < uniq.length; i += 100) {
    const { data, error } = await db().from(table).select(`id, ${col}`).in("id", uniq.slice(i, i + 100));
    if (error) throw error;
    for (const r of (data ?? []) as unknown as Record<string, string | null>[]) {
      const v = r[col]?.trim();
      if (r.id && v) out.set(r.id, v);
    }
  }
  return out;
}

export async function listReportsForAdmin(): Promise<AdminReportsView> {
  const base = "id, reason, detail, created_at, handled_at, reporter_user_id";
  const [job, applicant, ai] = await Promise.all([
    readKind("job", `${base}, job_id`),
    readKind("applicant", `${base}, applicant_user_id, business_id`),
    readKind("ai", `${base}, feature, output_excerpt`),
  ]);

  const all = [...job.rows, ...applicant.rows, ...ai.rows];
  const [people, jobs, jobHidden, businesses] = await Promise.all([
    nameMap("profiles", "name", [...all.map((r) => r.reporter_user_id), ...applicant.rows.map((r) => r.applicant_user_id as string | null)]),
    nameMap("jobs", "title", job.rows.map((r) => r.job_id as string | null)),
    nameMap("jobs", "hidden_reason", job.rows.map((r) => r.job_id as string | null)),
    nameMap("employer_businesses", "business_name", applicant.rows.map((r) => r.business_id as string | null)),
  ]);

  const common = (kind: ReportKind, r: Raw) => ({
    id: r.id,
    kind,
    reason: r.reason,
    detail: r.detail?.trim() || null,
    createdAt: r.created_at,
    handledAt: r.handled_at,
    reporterId: r.reporter_user_id,
    reporterName: r.reporter_user_id ? (people.get(r.reporter_user_id) ?? null) : null,
  });

  return {
    rows: {
      job: job.rows.map((r) => {
        const jobId = r.job_id as string;
        return {
          ...common("job", r),
          targetLabel: jobs.get(jobId) ?? "지워진 공고",
          targetHref: `/jobs/${jobId}`,
          businessName: null,
          excerpt: null,
          hiddenByReports: jobHidden.get(jobId) === "reports",
        };
      }),
      applicant: applicant.rows.map((r) => {
        const who = r.applicant_user_id as string | null;
        const biz = r.business_id as string | null;
        return {
          ...common("applicant", r),
          targetLabel: who ? (people.get(who) ?? "이름 없는 회원") : "탈퇴한 회원",
          targetHref: who ? `/admin/users/${who}` : null,
          businessName: biz ? (businesses.get(biz) ?? null) : null,
          excerpt: null,
          hiddenByReports: false,
        };
      }),
      ai: ai.rows.map((r) => ({
        ...common("ai", r),
        targetLabel: (r.feature as string) ?? null,
        targetHref: null,
        businessName: null,
        excerpt: (r.output_excerpt as string | null)?.trim() || null,
        hiddenByReports: false,
      })),
    },
    openCounts: { job: job.open, applicant: applicant.open, ai: ai.open },
  };
}

/** 처리했어요(이미 처리된 줄은 그대로 — 처음 처리한 사람 · 시각을 지킨다).
 *  "done": 처리함 · "already": 이미 처리된 신고 · "missing": 없는 신고 */
export async function markReportHandled(kind: ReportKind, id: string, adminUserId: string): Promise<"done" | "already" | "missing"> {
  const { data, error } = await db()
    .from(TABLE[kind])
    .update({ handled_at: new Date().toISOString(), handled_by: adminUserId })
    .eq("id", id)
    .is("handled_at", null)
    .select("id");
  // 잘못된 id 꼴(22P02)은 "없음"으로
  if (error?.code === "22P02") return "missing";
  if (error) throw error;
  if ((data ?? []).length > 0) return "done";
  const { data: found, error: findError } = await db().from(TABLE[kind]).select("id").eq("id", id).maybeSingle();
  if (findError) throw findError;
  return found ? "already" : "missing";
}
