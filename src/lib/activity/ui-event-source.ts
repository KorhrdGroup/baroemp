/**
 * 기록이 어디서 왔는지: 웹 / 아이폰 앱 / 안드로이드 앱.
 * 앱은 웹뷰 User-Agent 끝에 "BaroJobApp/버전" 을 붙인다(apps/mobile/capacitor.config.ts).
 */
export type EventSource = "web" | "app_ios" | "app_android";

export function eventSourceFromUserAgent(ua: string | null | undefined): EventSource {
  const value = ua ?? "";
  if (!value.includes("BaroJobApp")) return "web";
  return /Android/i.test(value) ? "app_android" : "app_ios";
}
