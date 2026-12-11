import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getResumeRepository } from "@/lib/repositories";
import { resumeMailRecipient } from "@/lib/resume/resume-mail";
import { isSameOriginRequest } from "@/lib/http/same-origin";
import { resumeMailReady, sendResumeMail } from "@/services/resume-mail.service";

/*
  앱 이력서 미리보기 "내 메일로 보내기"(12-11). 서버 함수가 아니라 따로 둔 주소인 것은, 이력서를 PDF 로 찍는 크롬(@sparticuz/chromium)을
  이 주소의 서버 함수에만 싣기 위해서다(next.config outputFileTracingIncludes) — 다른 화면 함수가 무거워지지 않게.
  받는 곳은 확인된 메일만(번호로 확인한 메일 · 소셜이 확인한 메일, lib/resume/resume-mail — 로그인 메일은 인증 없이 만들어져 쓰지 않는다) — 이력서에 적은 이메일은 쓰지 않는다. 남의 이력서는 보낼 수 없다.
  응답: { ok: true, email } · { ok: false, reason: "login" | "not-found" | "no-email" | "unavailable" | "too-many" | "too-big" | "failed" }
*/

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ ok: false, reason: "failed" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, reason: "login" }, { status: 401 });
  const { id } = await params;
  const resume = await getResumeRepository().findById(id);
  if (!resume || resume.userId !== user.id) return NextResponse.json({ ok: false, reason: "not-found" }, { status: 404 });
  if (!resumeMailReady()) return NextResponse.json({ ok: false, reason: "unavailable" });

  const email = resumeMailRecipient(user);
  if (!email) return NextResponse.json({ ok: false, reason: "no-email" });

  const result = await sendResumeMail({ resumeId: resume.id, userId: user.id, to: email, name: resume.name });
  return NextResponse.json(result.ok ? { ok: true, email } : result);
}
