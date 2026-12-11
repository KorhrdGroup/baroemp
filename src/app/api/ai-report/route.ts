import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isAiReportFeature, isAiReportReason } from "@/lib/ai/report";
import { reportAiOutput } from "@/services/ai-output-report.service";

/**
 * AI 결과 신고(화면의 "AI 결과 신고" 칸, src/features/ai-report/ai-report-box.tsx). 로그인한 회원만.
 *
 * 서버 액션이 아니라 일반 요청으로 받는다: 서버 액션은 한 화면에서 한 번에 하나씩 차례로 나가서,
 * 이력서 편집처럼 다른 작업이 걸려 있는 화면에서는 신고가 "저장"을 누를 때까지 나가지 않았다(12-11 운영 확인).
 */
export async function POST(request: NextRequest) {
  let body: { feature?: unknown; reason?: unknown; detail?: unknown; excerpt?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청이에요." }, { status: 400 });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "로그인이 끊겼어요. 다시 로그인해 주세요." }, { status: 401 });
  const feature = String(body.feature ?? "");
  const reason = String(body.reason ?? "");
  if (!isAiReportFeature(feature)) return NextResponse.json({ ok: false, error: "신고할 수 없는 화면이에요." }, { status: 400 });
  if (!isAiReportReason(reason)) return NextResponse.json({ ok: false, error: "신고 사유를 골라 주세요." }, { status: 400 });
  try {
    await reportAiOutput({
      userId: user.id,
      feature,
      reason,
      detail: typeof body.detail === "string" ? body.detail : "",
      excerpt: typeof body.excerpt === "string" ? body.excerpt : "",
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[ai-report] 신고 저장 실패", e);
    return NextResponse.json({ ok: false, error: "잠시 문제가 생겼어요. 다시 시도해 주세요." }, { status: 500 });
  }
}
