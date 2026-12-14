import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { logActivityEvent } from "@/lib/activity/event-logger";
import { normalizePhone } from "@/lib/utils/phone";
import { sendTemplateAlimtalk } from "@/lib/alimtalk";
import { buildAssessmentResult, isMobilePhone, safeRecipientName } from "@/lib/alimtalk/templates";
import { getAssessmentResultBySession } from "@/features/assessment-engine/assessment-service";
import { missesRequiredQualification } from "@/features/assessment/recommendation-tracks";

/*
  직업진단 결과를 카카오톡(알림톡 UP_0030)으로 받기(12-14). 결과 화면의 버튼을 누른 본인에게만, 가입 때 적은 휴대폰 번호로.
  - 템플릿 문구가 "회원님이 요청하신"이라 진단이 끝날 때 자동으로 보내지 않는다.
  - 한 시간 3번 · 하루 5번. 보내기 "전에" 시도를 기록(activity_events assessment_result_kakao)하고 센다(이력서 메일과 같은 방식).
*/
const PER_HOUR = 3;
const PER_DAY = 5;

export type AssessmentKakaoResult = { ok: true; phoneTail: string } | { ok: false; reason: "not-found" | "no-phone" | "too-many" | "failed" };

/**
 * 받을 번호: 문자로 인증한 번호(point_phones)만. 내 정보의 번호(profiles.phone)는 인증 없이 바꿀 수 있어
 * 남의 번호로 보내는 데 쓰일 수 있다(Opus 재리뷰). 휴대폰 번호일 때만.
 */
async function verifiedMobile(userId: string): Promise<string | null> {
  const admin = createAdminSupabaseClient();
  if (!admin) return null;
  const { data } = await admin.from("point_phones").select("phone").eq("user_id", userId).maybeSingle();
  const phone = normalizePhone((data as { phone?: string | null } | null)?.phone);
  return phone && isMobilePhone(phone) ? phone : null;
}

/** 결과 화면에 버튼을 둘지: 인증한 휴대폰 번호가 있으면 끝 4자리, 아니면 null */
export async function assessmentKakaoPhoneTail(userId: string): Promise<string | null> {
  return (await verifiedMobile(userId))?.slice(-4) ?? null;
}

async function recordAttemptAndCount(userId: string, sessionId: string): Promise<{ hour: number; day: number } | null> {
  const admin = createAdminSupabaseClient();
  if (!admin) return null;
  try {
    await logActivityEvent({ userId, eventType: "assessment_result_kakao", entityType: "assessment", entityId: sessionId });
    const count = async (sinceMs: number) => {
      const { count: n, error } = await admin
        .from("activity_events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("event_type", "assessment_result_kakao")
        .gte("created_at", new Date(Date.now() - sinceMs).toISOString());
      if (error) throw error;
      return n ?? 0;
    };
    return { hour: await count(3_600_000), day: await count(86_400_000) };
  } catch (err) {
    console.error("[assessment-kakao] 시도 기록 · 세기 실패", err);
    return null;
  }
}

/** 던지지 않는다 */
export async function sendAssessmentResultKakao(input: {
  sessionId: string;
  userId: string;
  name?: string;
  /** 화면 맨 위에 내세운 직업(지금 지원할 수 있는 첫째). 추천 목록에 있을 때만 쓰고, 없으면 추천 첫째 */
  occupationId?: string;
}): Promise<AssessmentKakaoResult> {
  try {
    const found = await getAssessmentResultBySession(input.sessionId);
    // 본인(회원) 결과만. 비회원 결과 · 남의 결과는 없는 것처럼
    if (!found || found.result.userId !== input.userId) return { ok: false, reason: "not-found" };
    const recs = found.result.recommendations;
    const top = (input.occupationId && recs.find((r) => r.occupationId === input.occupationId)) || recs[0];
    if (!top) return { ok: false, reason: "not-found" };

    const admin = createAdminSupabaseClient();
    if (!admin) return { ok: false, reason: "failed" };
    const [{ data }, phone] = await Promise.all([
      admin.from("profiles").select("name").eq("id", input.userId).maybeSingle(),
      verifiedMobile(input.userId),
    ]);
    const profile = data as { name?: string | null } | null;
    if (!phone) return { ok: false, reason: "no-phone" };

    const tries = await recordAttemptAndCount(input.userId, input.sessionId);
    if (!tries) return { ok: false, reason: "failed" };
    if (tries.hour > PER_HOUR || tries.day > PER_DAY) return { ok: false, reason: "too-many" };

    const name = safeRecipientName(profile?.name || input.name);
    const sent = await sendTemplateAlimtalk({
      phone,
      name,
      // 점수는 화면과 같게: 자격이 더 필요한 직업은 화면이 직무 적합도(dimensionFitScore)를 보여 준다(Opus 리뷰)
      message: buildAssessmentResult({
        name,
        occupation: top.occupationName,
        score: missesRequiredQualification(top) ? top.dimensionFitScore : top.totalScore,
        resultId: input.sessionId,
      }),
    });
    if (!sent.ok) {
      console.error("[assessment-kakao] 발송 실패", { error: sent.error, uncertain: sent.uncertain });
      // 알리고가 받았는지 모르는 경우는 보낸 것으로 안내한다(다시 눌러 두 번 가지 않게)
      if (!sent.uncertain) return { ok: false, reason: "failed" };
    }
    return { ok: true, phoneTail: phone.slice(-4) };
  } catch (err) {
    console.error("[assessment-kakao] 실패", err);
    return { ok: false, reason: "failed" };
  }
}
