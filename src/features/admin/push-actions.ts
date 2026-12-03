"use server";

import { requireSessionUser, isAdminRole } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isPushConfigured, sendPushToTokens, sendPushToUsers } from "@/lib/push/fcm";
import { normalizePhone } from "@/lib/utils/phone";
import { sanitizeNextPath } from "@/lib/auth/redirect";

/**
 * 어드민 > 앱 푸시 발송.
 *  - me: 지금 로그인한 관리자 본인 기기(시험용)
 *  - member: 이메일 또는 휴대폰 번호로 찾은 회원 한 명의 기기
 *  - all: 앱을 설치하고 알림을 허용한 모든 기기(공지용 — 화면에서 한 번 더 확인받는다)
 */
export type PushTarget = "me" | "member" | "all";

export interface SendPushInput {
  target: PushTarget;
  title: string;
  body: string;
  url?: string;
  /** target=member 일 때 이메일 또는 휴대폰 번호 */
  member?: string;
}

export async function sendAdminPushAction(input: SendPushInput): Promise<{ ok: boolean; message: string }> {
  const user = await requireSessionUser();
  if (!isAdminRole(user.role)) return { ok: false, message: "관리자만 사용할 수 있습니다." };
  if (!isPushConfigured()) return { ok: false, message: "서버에 FIREBASE_SERVICE_ACCOUNT 가 없습니다(Vercel 환경변수)." };

  const title = input.title.trim().slice(0, 60);
  const body = input.body.trim().slice(0, 200);
  if (!title || !body) return { ok: false, message: "제목과 내용을 입력하세요." };
  const urlRaw = (input.url ?? "").trim();
  // 우리 사이트 안 경로만 된다(앱도 같은 검사로 따라간다). 틀린 주소를 홈으로 몰래 바꾸지 않고 알려 준다.
  if (urlRaw && sanitizeNextPath(urlRaw, "") !== urlRaw) {
    return { ok: false, message: "이동할 주소는 /jobs 처럼 / 로 시작하는 사이트 안 경로만 넣을 수 있습니다(따옴표 · 꺾쇠 · 역슬래시는 쓸 수 없습니다)." };
  }
  const url = urlRaw || "/";

  const admin = createAdminSupabaseClient();
  if (!admin) return { ok: false, message: "저장소 설정이 없습니다." };

  const msg = { title, body, url };
  let result;
  let who: string;

  if (input.target === "me") {
    result = await sendPushToUsers([user.id], msg);
    who = "내 기기";
  } else if (input.target === "member") {
    const q = (input.member ?? "").trim();
    if (!q) return { ok: false, message: "회원 이메일이나 휴대폰 번호를 입력하세요." };
    const phone = normalizePhone(q);
    const query = admin.from("profiles").select("id, name");
    /*
      한 사람이 카카오 · 네이버 · 애플로 따로 가입하면 같은 이메일 · 번호의 계정이 여럿 생긴다(소셜 계정은 따로 만들어진다).
      같은 사람으로 보고 모두에게 보낸다. 다만 너무 많으면(번호를 잘못 넣었거나 공용 값) 막는다.
    */
    const { data: found } = q.includes("@")
      ? await query.ilike("email", q.replace(/[\\%_]/g, "\\$&")).limit(6) // 대소문자 무시, % · _ 는 글자 그대로
      : await query.eq("phone", phone ?? "").limit(6);
    if (!found || found.length === 0) return { ok: false, message: "그 이메일 · 번호로 가입한 회원을 찾지 못했어요." };
    if (found.length > 5) return { ok: false, message: "같은 값으로 찾은 계정이 너무 많아요. 이메일을 정확히 넣어 주세요." };
    result = await sendPushToUsers(
      found.map((f) => f.id as string),
      msg,
    );
    const name = found.map((f) => f.name as string | null).find(Boolean) ?? "회원";
    who = found.length > 1 ? `${name}님 계정 ${found.length}개의 기기` : `${name}님 기기`;
  } else {
    const tokens: string[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from("push_tokens").select("token").range(from, from + 999);
      if (error) return { ok: false, message: "기기 목록을 읽지 못했어요." };
      tokens.push(...(data ?? []).map((r) => r.token as string));
      if (!data || data.length < 1000) break;
    }
    result = await sendPushToTokens(tokens, msg);
    who = "전체 기기";
  }

  if (result.sent + result.failed === 0) {
    return {
      ok: false,
      message: `${who}: 알림을 받을 기기가 없어요. 앱을 설치하고 알림을 허용한 뒤, 그 기기에서 로그인해 있어야 해요.`,
    };
  }
  const extra = result.removed > 0 ? ` · 앱을 지운 기기 ${result.removed}대 정리` : "";
  return {
    ok: result.sent > 0,
    message: `${who}: ${result.sent}대 보냄${result.failed ? ` · ${result.failed}대 실패` : ""}${extra}`,
  };
}
