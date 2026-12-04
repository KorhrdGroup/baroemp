import { NextResponse, type NextRequest } from "next/server";
import {
  PREVIEW_COOKIE,
  PREVIEW_COOKIE_MAX_AGE,
  isValidPreviewKey,
  previewCookieValue,
} from "@/features/assessment-ai/preview-access";

/**
 * 숨은 링크 입구: /assessment/ai/enter?key=… → 키가 맞으면 30일 쿠키를 주고 진단 화면으로 보낸다.
 * 키가 틀리면 아무 표시 없이 홈으로(이런 화면이 있다는 것도 알리지 않는다).
 */
export function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("key");
  // 쿠키는 들어온 주소(도메인)에 저장되므로, 같은 주소 안에서 이동한다(www 유무가 달라 쿠키를 잃지 않게).
  if (!isValidPreviewKey(key)) return NextResponse.redirect(new URL("/", request.url));
  const res = NextResponse.redirect(new URL("/assessment/ai", request.url));
  res.cookies.set(PREVIEW_COOKIE, previewCookieValue()!, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: PREVIEW_COOKIE_MAX_AGE,
  });
  return res;
}
