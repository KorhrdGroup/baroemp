import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
  진단 기록(직업진단 세션 · 결과, 지원금 진단 세션)은 회원 열이 ON DELETE SET NULL 이라 회원을 지워도 anonymous_id 와 함께 남는다.
  그러면 같은 기기로 다시 가입할 때 linkAnonymousCareerDataToUser 가 옛 기록을 새 계정에 다시 붙인다
  (12-11 확인: 카카오로 탈퇴 → 재가입했는데 예전 진단이 그대로 보임). 탈퇴 · 테스트 계정 초기화 때 지운다.
  답변은 세션을 따라 지워지고(CASCADE), 결과 → 세션 링크는 SET NULL 이라 순서에 상관없이 지울 수 있다.

  두 단계로 나눈다: 회원을 지우기 "전에" 지울 행을 골라 두고, 회원이 실제로 지워진 "뒤에" 지운다
  — 회원 지우기가 실패하면 계정은 살아 있는데 진단만 사라지는 일이 없게.
*/
const TABLES = ["assessment_results", "assessment_sessions", "support_assessment_sessions"] as const;

export interface AssessmentCleanup {
  /** 골라 둔 진단 기록을 지운다(회원을 지운 뒤에 부른다). 실패해도 던지지 않고, 남은 표 이름을 돌려준다 */
  run(): Promise<string[]>;
}

/**
 * 지울 진단 기록을 고른다: 이 회원의 기록 + 이 기기(anonymousId)에서 비회원으로 남긴, 아직 회원에 안 붙은 기록.
 * 함께 활동 기록(activity_events)의 기기 번호도 비운다 — 이것도 SET NULL 로 남아 같은 기기의 새 계정에 다시 붙는다
 * (통계에는 남고 누구 기기인지만 지워진다).
 */
export async function prepareMemberAssessmentCleanup(
  db: SupabaseClient,
  input: { userId: string; anonymousId?: string },
): Promise<AssessmentCleanup> {
  const ids: Record<string, string[]> = {};
  for (const table of TABLES) {
    const found = new Set<string>();
    const byUser = await db.from(table).select("id").eq("user_id", input.userId).limit(5000);
    if (byUser.error) console.error("[assessment-cleanup] select failed", table, byUser.error.code);
    for (const r of byUser.data ?? []) found.add(String(r.id));
    if (input.anonymousId) {
      const byDevice = await db.from(table).select("id").eq("anonymous_id", input.anonymousId).is("user_id", null).limit(5000);
      if (byDevice.error) console.error("[assessment-cleanup] select by device failed", table, byDevice.error.code);
      for (const r of byDevice.data ?? []) found.add(String(r.id));
    }
    ids[table] = [...found];
  }

  const events = await db.from("activity_events").update({ anonymous_id: null }).eq("user_id", input.userId).not("anonymous_id", "is", null);
  if (events.error) console.error("[assessment-cleanup] activity anonymous clear failed", events.error.code);

  return {
    async run() {
      const failed: string[] = [];
      for (const table of TABLES) {
        const list = ids[table];
        for (let i = 0; i < list.length; i += 100) {
          const { error } = await db.from(table).delete().in("id", list.slice(i, i + 100));
          if (error) {
            failed.push(table);
            break;
          }
        }
      }
      if (failed.length > 0) console.error("[assessment-cleanup] delete failed", failed);
      return failed;
    },
  };
}
