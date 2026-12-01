import "server-only";
import { headers } from "next/headers";

/**
 * 바로취업 앱(Capacitor) 안에서 연 요청인지. 앱은 웹뷰 User-Agent 끝에 "BaroJobApp/버전" 을 붙인다
 * (apps/mobile/capacitor.config.ts 의 appendUserAgent).
 *
 * 앱 전용 화면은 이 값으로만 나눈다 — 휴대폰 브라우저(모바일웹)는 지금 화면 그대로 둔다.
 * 데이터 · 로그인 · DB 는 웹과 같고, 겉모양만 다르다.
 */
export async function isAppRequest(): Promise<boolean> {
  const ua = (await headers()).get("user-agent") ?? "";
  return ua.includes("BaroJobApp");
}
