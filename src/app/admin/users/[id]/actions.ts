"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser, isAdminRole } from "@/lib/auth/session";
import { addMemberNote } from "@/services/member-extras.service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 회원 상세 관리자 메모 남기기(이사님 요청 12번).
 * 운영 빌드는 Server Action 이 던진 문구를 지우므로 실패는 { ok:false, error } 로 돌려준다.
 */
export async function addMemberNoteAction(
  userId: string,
  body: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) return { ok: false, error: "관리자만 할 수 있습니다." };
  if (typeof userId !== "string" || !UUID_RE.test(userId)) return { ok: false, error: "회원을 찾지 못했습니다." };
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return { ok: false, error: "메모 내용을 적어 주세요." };
  if (text.length > 2000) return { ok: false, error: "메모는 2,000자까지 남길 수 있어요." };

  const result = await addMemberNote(userId, text, { id: user.id, name: user.name?.trim() || user.email || "관리자" });
  if (result.ok) revalidatePath(`/admin/users/${userId}`);
  return result;
}
