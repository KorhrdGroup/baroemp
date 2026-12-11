"use server";

import { revalidatePath } from "next/cache";
import { requireSessionUser, isAdminRole } from "@/lib/auth/session";
import { decorateAdPush, isAdQuietHour } from "@/lib/push/ad-push-rules";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isPushConfigured, listPushTokens, sendPushToTokens, type PushTokenRow } from "@/lib/push/fcm";
import { normalizePhone } from "@/lib/utils/phone";
import { sanitizeNextPath } from "@/lib/auth/redirect";

/**
 * 어드민 > 앱 푸시 발송.
 *  - me: 지금 로그인한 관리자 본인 기기(시험용)
 *  - member: 이메일 또는 휴대폰 번호로 찾은 회원 한 명의 기기
 *  - all: 앱을 설치하고 알림을 허용한 모든 기기(공지용 — 화면에서 한 번 더 확인받는다)
 */
export type PushTarget = "me" | "member" | "all";
/**
 * notice: 서비스 공지 · 안내(동의 없이 보낼 수 있는 것).
 * ad: 광고 · 홍보 — 마케팅 수신에 동의한 회원 기기에만 가고, 제목 앞에 "(광고)", 내용 끝에 수신 거부 방법을 붙인다
 * (정보통신망법 제50조 · 애플 심사 4.5.4: 광고성 푸시는 동의한 사람에게만, 끄는 방법과 함께).
 */
export type PushKind = "notice" | "ad";

export interface SendPushInput {
  target: PushTarget;
  /** 없으면 공지 */
  kind?: PushKind;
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

  const isAd = input.kind === "ad";
  const titleRaw = input.title.trim().slice(0, 60);
  const bodyRaw = input.body.trim().slice(0, 200);
  if (!titleRaw || !bodyRaw) return { ok: false, message: "제목과 내용을 입력하세요." };
  // 광고: 밤 9시 ~ 아침 8시(한국 시간)에는 보내지 않는다. 제목 앞 "(광고)", 내용 끝 수신 거부 방법(lib/push/ad-push-rules)
  if (isAd && isAdQuietHour(new Date())) {
    return { ok: false, message: "광고 알림은 밤 9시부터 아침 8시까지 보낼 수 없어요. 아침 8시 이후에 보내 주세요." };
  }
  const { title, body } = isAd ? decorateAdPush(titleRaw, bodyRaw) : { title: titleRaw, body: bodyRaw };
  const urlRaw = (input.url ?? "").trim();
  // 우리 사이트 안 경로만 된다(앱도 같은 검사로 따라간다). 틀린 주소를 홈으로 몰래 바꾸지 않고 알려 준다.
  if (urlRaw && sanitizeNextPath(urlRaw, "") !== urlRaw) {
    return { ok: false, message: "이동할 주소는 /jobs 처럼 / 로 시작하는 사이트 안 경로만 넣을 수 있습니다(따옴표 · 꺾쇠 · 역슬래시는 쓸 수 없습니다)." };
  }
  const url = urlRaw || "/";

  const admin = createAdminSupabaseClient();
  if (!admin) return { ok: false, message: "저장소 설정이 없습니다." };

  // 1) 누구에게 보낼지(기기 목록)를 먼저 정한다.
  let rows: PushTokenRow[] | null;
  let who: string;

  if (input.target !== "me" && input.target !== "member" && input.target !== "all") {
    return { ok: false, message: "보낼 대상을 골라 주세요." };
  }
  if (input.target === "me") {
    rows = await listPushTokens([user.id]);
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
    rows = await listPushTokens(found.map((f) => f.id as string));
    const name = found.map((f) => f.name as string | null).find(Boolean) ?? "회원";
    who = found.length > 1 ? `${name}님 계정 ${found.length}개의 기기` : `${name}님 기기`;
  } else {
    rows = await listPushTokens();
    who = "전체 기기";
  }
  if (!rows) return { ok: false, message: "기기 목록을 읽지 못했어요." };

  // 광고는 마케팅 수신에 동의한 회원의 기기에만(로그인 안 한 기기 · 동의 안 한 회원은 뺀다)
  let skipped = 0;
  if (isAd) {
    const consented = await marketingConsentedIds(admin, rows.map((r) => r.userId).filter((id): id is string => Boolean(id)));
    if (!consented) return { ok: false, message: "마케팅 수신 동의를 확인하지 못해 보내지 않았어요. 잠시 뒤 다시 해 주세요." };
    const before = rows.length;
    rows = rows.filter((r) => r.userId && consented.has(r.userId));
    skipped = before - rows.length;
    if (rows.length === 0) {
      return { ok: false, message: `${who}: 마케팅 수신에 동의한 회원의 기기가 없어 보내지 않았어요(동의 안 함 · 로그인 안 함 ${skipped}대).` };
    }
  }

  // 2) 발송 기록을 먼저 만들어 번호를 알림에 싣는다(앱이 알림을 열 때 이 번호를 남겨 "어느 푸시를 열었는지" 센다).
  //    기록을 못 남겨도(표가 아직 없는 등) 발송은 그대로 한다 — 그 푸시는 통계에서 "어느 푸시인지 모름"으로 잡힌다.
  const campaignId = rows.length > 0 ? await createCampaign(admin, { title, body, url, target: input.target, sentBy: user.id }) : null;

  const result = await sendPushToTokens(
    rows.map((r) => r.token),
    { title, body, url, campaignId: campaignId ?? undefined },
  );

  // 3) 결과와 실제로 간 기기(회원 번호 · 비로그인)를 남긴다.
  if (campaignId) {
    await finishCampaign(admin, campaignId, rows, result.delivered, result.sent, result.failed);
    // 아래 "푸시별 반응" 표에 방금 보낸 줄이 바로 보이게.
    revalidatePath("/admin/push");
  }

  if (result.sent + result.failed === 0) {
    return {
      ok: false,
      message: `${who}: 알림을 받을 기기가 없어요. 앱을 설치하고 알림을 허용한 뒤, 그 기기에서 로그인해 있어야 해요.`,
    };
  }
  const extra =
    (result.removed > 0 ? ` · 앱을 지운 기기 ${result.removed}대 정리` : "") +
    (skipped > 0 ? ` · 광고 수신 동의 없어 뺀 기기 ${skipped}대` : "");
  return {
    ok: result.sent > 0,
    message: `${who}: ${result.sent}대 보냄${result.failed ? ` · ${result.failed}대 실패` : ""}${extra}`,
  };
}

type AdminClient = NonNullable<ReturnType<typeof createAdminSupabaseClient>>;

/** 마케팅 수신에 동의한 회원 번호(100명씩 읽는다). 읽기에 실패하면 null — 광고는 보내지 않는다 */
async function marketingConsentedIds(admin: AdminClient, userIds: string[]): Promise<Set<string> | null> {
  const ids = [...new Set(userIds)];
  const out = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from("profiles").select("id").in("id", ids.slice(i, i + 100)).eq("marketing_consent", true);
    if (error) {
      console.error("[push] marketing consent lookup failed", { code: error.code });
      return null;
    }
    for (const r of data ?? []) out.add(r.id as string);
  }
  return out;
}

/** 발송 기록 한 건을 만든다. 실패하면 null(발송은 막지 않는다). */
async function createCampaign(
  admin: AdminClient,
  c: { title: string; body: string; url: string; target: PushTarget; sentBy: string },
): Promise<string | null> {
  const { data, error } = await admin
    .from("push_campaigns")
    .insert({ title: c.title, body: c.body, url: c.url, target: c.target, sent_by: c.sentBy })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[push] campaign insert failed", { code: error?.code });
    return null;
  }
  return data.id as string;
}

/** 보낸 결과와, 실제로 간 기기마다 회원 번호(비로그인 기기는 비움)를 적는다. 토큰은 적지 않는다. */
async function finishCampaign(
  admin: AdminClient,
  campaignId: string,
  rows: PushTokenRow[],
  delivered: string[],
  sent: number,
  failed: number,
) {
  const { error } = await admin.from("push_campaigns").update({ devices_sent: sent, devices_failed: failed }).eq("id", campaignId);
  if (error) console.error("[push] campaign update failed", { code: error.code });
  const owner = new Map(rows.map((r) => [r.token, r.userId]));
  // 기기 주인(push_tokens.user_id)은 로그인 계정 번호라 회원 정보(profiles)가 없을 수 있다(발송 중 탈퇴 등).
  // 받은 명단은 profiles 를 가리키므로, 회원 정보가 있는 사람만 적는다(없는 번호 하나 때문에 500줄 묶음이 통째로 실패하지 않게).
  const ownerIds = [...new Set(delivered.map((t) => owner.get(t)).filter((id): id is string => !!id))];
  const known = new Set<string>();
  for (let i = 0; i < ownerIds.length; i += 200) {
    const { data, error: pe } = await admin.from("profiles").select("id").in("id", ownerIds.slice(i, i + 200));
    if (pe) console.error("[push] recipient profile check failed", { code: pe.code });
    for (const r of data ?? []) known.add(String(r.id));
  }
  const recipients = delivered
    .map((t) => owner.get(t) ?? null)
    .filter((uid) => uid === null || known.has(uid))
    .map((uid) => ({ campaign_id: campaignId, user_id: uid }));
  for (let i = 0; i < recipients.length; i += 500) {
    const { error: e } = await admin.from("push_campaign_recipients").insert(recipients.slice(i, i + 500));
    // 한 묶음이 실패해도(발송 중 탈퇴 등) 다음 묶음은 계속 적는다 — 멈추면 "받은 사람"이 줄어 열람 비율이 부풀어 보인다.
    if (e) console.error("[push] campaign recipients insert failed", { code: e.code, from: i });
  }
}
