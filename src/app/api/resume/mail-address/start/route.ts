import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOriginRequest } from "@/lib/http/same-origin";
import { startMailAddressCheck } from "@/services/mail-address.service";

/*
  이력서 받을 메일 확인 ① 번호 보내기(12-11, services/mail-address.service). body { email }.
  응답: { ok: true, email } · { ok: false, reason: "login" | "bad-email" | "too-many" | "unavailable" | "failed" }
*/

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ ok: false, reason: "failed" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, reason: "login" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email : "";
  return NextResponse.json(await startMailAddressCheck(user.id, email));
}
