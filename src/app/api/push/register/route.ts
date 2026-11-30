import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/auth/session";
import { PUSH_TOKEN_COOKIE } from "@/lib/push/link";

/**
 * 앱 푸시 토큰 등록 (src/features/app-shell/app-push.ts 가 앱이 켜질 때마다 부른다).
 *
 * 회원 연결은 세션 쿠키로만 한다(요청 본문의 회원 번호는 믿지 않는다).
 * 로그아웃한 채로 다시 보내면 user_id 를 비워, 그 기기로 개인 알림이 더 가지 않게 한다.
 */
export async function POST(request: NextRequest) {
  let body: { token?: unknown; platform?: unknown; appVersion?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad_json" }, { status: 400 });
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  const platform = body.platform === "ios" || body.platform === "android" ? body.platform : null;
  const appVersion = typeof body.appVersion === "string" ? body.appVersion.slice(0, 40) : null;
  // FCM 토큰은 보통 150~200자, 영문 · 숫자 · ":_-" 만 쓴다. 모양이 다르면 받지 않는다(가짜 토큰으로 표를 불리지 못하게).
  if (!/^[A-Za-z0-9:_-]{100,400}$/.test(token) || !platform) {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  if (!admin) return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });

  const user = await getCurrentUser();
  const { error } = await admin.from("push_tokens").upsert(
    {
      token,
      platform,
      app_version: appVersion,
      user_id: user?.id ?? null,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "token" },
  );
  if (error) {
    console.error("[push] token register failed", { code: error.code, message: error.message });
    return NextResponse.json({ ok: false, error: "db" }, { status: 500 });
  }
  const response = NextResponse.json({ ok: true, linked: Boolean(user) });
  // 로그인 · 로그아웃 처리(서버)가 이 기기의 토큰을 알아야 곧바로 회원 연결을 바꿀 수 있다(src/lib/push/link.ts).
  response.cookies.set(PUSH_TOKEN_COOKIE, token, {
    httpOnly: true,
    // 로컬 http 로 앱을 시험할 때도 쿠키가 남게(운영은 https 라 늘 Secure).
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
