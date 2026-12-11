import "server-only";
import { cookies } from "next/headers";
import { HOME_AB_COOKIE, homeAbShareOfB, homeAbShown } from "./home-ab";

/** 이 요청에 보일 앱 홈(A · B). 그룹은 proxy 가 쿠키로 정해 둔다(home-ab.ts). */
export async function appHomeVariant(): Promise<"a" | "b"> {
  return homeAbShown((await cookies()).get(HOME_AB_COOKIE)?.value, homeAbShareOfB());
}
