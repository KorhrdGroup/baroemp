import { notFound } from "next/navigation";
import { requireAdmin, type CurrentUser } from "./session";

/**
 * 관리자 화면(page) 맨 위에서 부른다.
 * admin/layout.tsx 의 검사만으로는 부족하다: Next.js 는 layout 이 화면을 감춰도 page 를 따로 실행하고,
 * 그 결과(회원 정보 등)가 응답 데이터(RSC Payload)에 실려 나갈 수 있다(Next 16 문서 authentication.md).
 * 비로그인이면 로그인 화면으로, 로그인했지만 관리자가 아니면 404 로 끝내서 데이터를 읽기 전에 멈춘다.
 * getCurrentUser 는 요청당 한 번만 조회하므로(React cache) layout 과 겹쳐 불러도 DB 조회가 늘지 않는다.
 */
export async function assertAdminPage(nextPath = "/admin"): Promise<CurrentUser> {
  const admin = await requireAdmin(nextPath);
  if (!admin) notFound();
  return admin;
}
