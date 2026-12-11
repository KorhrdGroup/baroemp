import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { isSameOriginRequest } from "@/lib/http/same-origin";
import { confirmMailAddress } from "@/services/mail-address.service";

/*
  이력서 받을 메일 확인 ② 번호 맞추기(12-11, services/mail-address.service). body { code }.
  응답: { ok: true, email } · { ok: false, reason: "login" | "wrong" | "expired" | "too-many" | "failed" }
*/

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ ok: false, reason: "failed" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, reason: "login" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.slice(0, 20) : "";
  return NextResponse.json(await confirmMailAddress(user.id, code));
}
