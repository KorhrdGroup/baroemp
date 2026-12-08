import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { REGION_LABELS } from "@/lib/labels";

/**
 * 관리자 > 회원 상세에 더 붙이는 것(2026-12-04 이사님 요청).
 * - 14번: 회원이 직업진단에서 고른 답(질문 → 답)
 * - 12번: 관리자 메모(admin_member_notes, 0109)
 */

const SECTION_LABELS: Record<string, string> = {
  basic: "기본 정보",
  career: "경력 · 자격",
  personality: "성향",
  condition: "근무 조건",
  readiness: "준비 상태",
};

export interface AssessmentAnswerLine {
  sectionLabel: string;
  question: string;
  answer: string;
}

export interface MemberAssessmentAnswers {
  /** 가장 최근에 끝낸 직업진단 시각 */
  completedAt?: string;
  lines: AssessmentAnswerLine[];
}

type AnswerRow = {
  session_id: string;
  question_id: string;
  option_id: string | null;
  option_ids: unknown;
  answer_value: unknown;
};
type QuestionRow = {
  id: string;
  section: string | null;
  question_text: string | null;
  prompt: string | null;
  answer_type: string | null;
  order_index: number | null;
  min_scale: number | null;
  max_scale: number | null;
  metadata: Record<string, unknown> | null;
};
type OptionRow = { id: string; option_text: string | null; label: string | null };

const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const won = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? `${n.toLocaleString("ko-KR")}만원` : "");

/**
 * 회원이 직업진단에서 고른 답. 다시 한 진단은 앞서 답한 문항을 건너뛰기도 해서,
 * 끝낸 진단 전부에서 문항마다 가장 최근 답을 모은다. 실패하면 던진다(빈 답과 구분).
 */
export async function getMemberAssessmentAnswers(userId: string): Promise<MemberAssessmentAnswers> {
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");

  const { data: sessions, error: sErr } = await admin
    .from("assessment_sessions")
    .select("id, completed_at")
    .eq("user_id", userId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(20);
  if (sErr) throw new Error(`직업진단 기록 조회 실패: ${sErr.message}`);
  if (!sessions || sessions.length === 0) return { lines: [] };

  const order = new Map(sessions.map((s, i) => [String(s.id), i]));
  const { data: answers, error: aErr } = await admin
    .from("assessment_answers")
    .select("session_id, question_id, option_id, option_ids, answer_value")
    .in(
      "session_id",
      sessions.map((s) => s.id),
    );
  if (aErr) throw new Error(`직업진단 답 조회 실패: ${aErr.message}`);

  // 문항마다 가장 최근 진단의 답 하나
  const latest = new Map<string, AnswerRow>();
  for (const a of (answers ?? []) as AnswerRow[]) {
    const prev = latest.get(a.question_id);
    if (!prev || (order.get(a.session_id) ?? 99) < (order.get(prev.session_id) ?? 99)) latest.set(a.question_id, a);
  }
  if (latest.size === 0) return { completedAt: sessions[0].completed_at ?? undefined, lines: [] };

  const { data: questions, error: qErr } = await admin
    .from("assessment_questions")
    .select("id, section, question_text, prompt, answer_type, order_index, min_scale, max_scale, metadata")
    .in("id", [...latest.keys()]);
  if (qErr) throw new Error(`직업진단 문항 조회 실패: ${qErr.message}`);

  const optionIds = new Set<string>();
  for (const a of latest.values()) {
    if (a.option_id) optionIds.add(a.option_id);
    for (const id of asStrings(a.option_ids)) optionIds.add(id);
  }
  const optionText = new Map<string, string>();
  if (optionIds.size > 0) {
    const { data: options, error: oErr } = await admin
      .from("assessment_options")
      .select("id, option_text, label")
      .in("id", [...optionIds]);
    if (oErr) throw new Error(`직업진단 보기 조회 실패: ${oErr.message}`);
    for (const o of (options ?? []) as OptionRow[]) optionText.set(o.id, o.option_text ?? o.label ?? "");
  }

  const lines = ((questions ?? []) as QuestionRow[])
    .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
    .map((q) => {
      const a = latest.get(q.id)!;
      return {
        sectionLabel: SECTION_LABELS[q.section ?? ""] ?? q.section ?? "",
        question: q.question_text ?? q.prompt ?? "",
        answer: formatAnswer(q, a, optionText),
      };
    })
    .filter((l) => l.answer);

  return { completedAt: sessions[0].completed_at ?? undefined, lines };
}

function formatAnswer(q: QuestionRow, a: AnswerRow, optionText: Map<string, string>): string {
  const v = a.answer_value;
  switch (q.answer_type) {
    case "REGION": {
      // 저장 형식은 { sido: "seoul" } (지역 코드 하나). 예전 · 다른 형식이면 배열도 받는다.
      const raw = isObj(v) ? (typeof v.sido === "string" ? [v.sido] : asStrings(v.sido)) : [];
      return raw.map((code) => (REGION_LABELS as Record<string, string>)[code] ?? code).join(", ");
    }
    case "SALARY_RANGE": {
      if (!isObj(v)) return "";
      const [min, max] = [won(v.min), won(v.max)];
      return min && max ? `${min} ~ ${max}` : min ? `${min} 이상` : max ? `${max} 이하` : "";
    }
    case "NUMBER": {
      const unit = typeof q.metadata?.unit === "string" ? q.metadata.unit : "";
      // 비워 두면 0 으로 저장된다 → "없음"으로 보인다(경력 0년 = 없음과 같은 뜻).
      return typeof v === "number" ? (v === 0 ? "없음(0)" : `${v}${unit}`) : "";
    }
    case "SCALE": {
      if (typeof v !== "number") return "";
      return q.min_scale != null && q.max_scale != null ? `${v}점 (${q.min_scale}~${q.max_scale})` : `${v}점`;
    }
    default: {
      const ids = a.option_id ? [a.option_id] : asStrings(a.option_ids);
      const picked = ids.map((id) => optionText.get(id)).filter((t): t is string => !!t);
      const custom = isObj(v) ? asStrings(v.custom) : [];
      return [...picked, ...custom].join(", ");
    }
  }
}

export interface MemberNote {
  id: string;
  body: string;
  authorName: string;
  createdAt: string;
}

/** 관리자 메모(최근 순). 실패하면 던진다. */
export async function listMemberNotes(userId: string): Promise<MemberNote[]> {
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");
  const { data, error } = await admin
    .from("admin_member_notes")
    .select("id, body, author_name, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`관리자 메모 조회 실패: ${error.message}`);
  return (data ?? []).map((r) => ({
    id: String(r.id),
    body: String(r.body),
    authorName: String(r.author_name ?? ""),
    createdAt: String(r.created_at),
  }));
}

/** 메모 남기기. 권한 확인은 부르는 Server Action 이 한다. */
export async function addMemberNote(
  userId: string,
  body: string,
  author: { id: string; name: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const admin = createAdminSupabaseClient();
  if (!admin) return { ok: false, error: "DB 에 연결하지 못했습니다." };
  const { error } = await admin
    .from("admin_member_notes")
    .insert({ user_id: userId, body, author_id: author.id, author_name: author.name });
  if (error) {
    if (error.code === "23503") return { ok: false, error: "회원을 찾지 못했습니다(탈퇴했을 수 있어요)." };
    return { ok: false, error: `메모를 저장하지 못했습니다: ${error.message}` };
  }
  return { ok: true };
}
