import "server-only";
import { sign as cryptoSign } from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/**
 * 앱 푸시 발송 (Firebase Cloud Messaging HTTP v1).
 *
 * 환경변수 FIREBASE_SERVICE_ACCOUNT: Firebase 콘솔 → 프로젝트 설정 → 서비스 계정 → "새 비공개 키 생성" 으로 받은
 * JSON 파일 내용 전체(한 줄). project_id · client_email · private_key 를 쓴다.
 * 아이폰도 FCM 을 거쳐 간다(Firebase 콘솔에 APNs 키를 올려 둔 경우).
 *
 * 무효 토큰(앱 삭제 · 토큰 교체)은 FCM 이 UNREGISTERED(또는 토큰을 가리키는 INVALID_ARGUMENT)로 답할 때만 지운다.
 */

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface PushMessage {
  title: string;
  body: string;
  /** 알림을 누르면 열 사이트 안 경로(예: "/jobs/123"). */
  url?: string;
  /** 발송 기록 번호(push_campaigns.id). 알림 데이터에 cid 로 실어, 앱이 열 때 어느 푸시였는지 기록하게 한다. */
  campaignId?: string;
}

export interface PushResult {
  sent: number;
  failed: number;
  removed: number;
  /** 실제로 보내진(FCM 이 받은) 토큰. 발송 기록에 "누구에게 갔는지"를 남길 때 쓴다. */
  delivered: string[];
}

export interface PushTokenRow {
  token: string;
  /** 비로그인 기기면 null */
  userId: string | null;
}

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) return null;
    return {
      project_id: parsed.project_id,
      client_email: parsed.client_email,
      // 환경변수에 넣을 때 줄바꿈이 \n 글자로 바뀌는 경우가 있다.
      private_key: parsed.private_key.replace(/\\n/g, "\n"),
    };
  } catch {
    return null;
  }
}

export function isPushConfigured(): boolean {
  return readServiceAccount() !== null;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

/** 서비스 계정으로 Google OAuth 접근 토큰을 받는다(1시간짜리, 메모리에 잠깐 보관). */
async function getAccessToken(sa: ServiceAccount): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const input = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = cryptoSign("RSA-SHA256", Buffer.from(input), sa.private_key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${input}.${signature}`,
    }),
    cache: "no-store",
  });
  const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: string };
  if (!json.access_token) throw new Error(`google oauth failed: ${json.error ?? res.status}`);
  cachedToken = { value: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return json.access_token;
}

/** 토큰 하나에 보낸다. 무효 토큰이면 "invalid" 를 돌려준다. */
async function sendOne(sa: ServiceAccount, accessToken: string, token: string, msg: PushMessage) {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: msg.title, body: msg.body },
        data: { ...(msg.url ? { url: msg.url } : {}), ...(msg.campaignId ? { cid: msg.campaignId } : {}) },
        android: { priority: "high", notification: { icon: "ic_stat_notify", color: "#2469FF" } },
        apns: { payload: { aps: { sound: "default" } } },
      },
    }),
    cache: "no-store",
  });
  if (res.ok) return "ok" as const;
  const json = (await res.json().catch(() => ({}))) as {
    error?: { status?: string; message?: string; details?: { errorCode?: string }[] };
  };
  const code = json.error?.details?.find((d) => d.errorCode)?.errorCode ?? json.error?.status;
  // 지워도 되는 경우는 "이 토큰은 더 없다"가 확실할 때뿐이다. INVALID_ARGUMENT 는 메시지가 잘못돼도 나오므로
  // 오류 문구가 토큰을 가리킬 때만 무효로 본다(설정 · 메시지 실수로 기기 목록이 통째로 지워지지 않게).
  if (code === "UNREGISTERED") return "invalid" as const;
  if (code === "INVALID_ARGUMENT" && /registration token/i.test(json.error?.message ?? "")) return "invalid" as const;
  console.error("[push] send failed", { status: res.status, code });
  return "failed" as const;
}

/**
 * 기기 목록을 읽는다. userIds 를 주면 그 회원들의 기기만, 안 주면 알림을 허용한 모든 기기.
 * 조회 1000행 상한이 있어 나눠 읽는다. 읽다 실패하면 null(일부만 읽은 목록으로 보내지 않게).
 */
export async function listPushTokens(userIds?: string[]): Promise<PushTokenRow[] | null> {
  const admin = createAdminSupabaseClient();
  if (!admin) return null;
  const rows: PushTokenRow[] = [];
  const add = (data: { token: unknown; user_id: unknown }[] | null) =>
    rows.push(...(data ?? []).map((r) => ({ token: r.token as string, userId: (r.user_id as string | null) ?? null })));
  if (userIds) {
    // 한 번에 100명씩 읽는다(긴 주소 피하기).
    for (let i = 0; i < userIds.length; i += 100) {
      const { data, error } = await admin
        .from("push_tokens")
        .select("token, user_id")
        .in("user_id", userIds.slice(i, i + 100))
        .range(0, 9999);
      if (error) {
        console.error("[push] token lookup failed", { code: error.code });
        return null;
      }
      add(data);
    }
    return rows;
  }
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("push_tokens").select("token, user_id").order("token").range(from, from + 999);
    if (error) {
      console.error("[push] token lookup failed", { code: error.code });
      return null;
    }
    add(data);
    if (!data || data.length < 1000) break;
  }
  return rows;
}

/** 회원(들)의 모든 기기에 보낸다. 회원 번호가 없으면 아무에게도 보내지 않는다. */
export async function sendPushToUsers(userIds: string[], msg: PushMessage): Promise<PushResult> {
  if (userIds.length === 0) return { sent: 0, failed: 0, removed: 0, delivered: [] };
  const rows = await listPushTokens(userIds);
  return sendPushToTokens(
    (rows ?? []).map((r) => r.token),
    msg,
  );
}

/** 토큰 목록에 보낸다(시험 발송 · 회원 묶음 발송 공통). */
export async function sendPushToTokens(tokens: string[], msg: PushMessage): Promise<PushResult> {
  const sa = readServiceAccount();
  const result: PushResult = { sent: 0, failed: 0, removed: 0, delivered: [] };
  if (!sa || tokens.length === 0) return result;
  const accessToken = await getAccessToken(sa);
  const invalid: string[] = [];
  // 한 번에 10개씩(FCM v1 은 토큰마다 요청 하나).
  for (let i = 0; i < tokens.length; i += 10) {
    const batch = tokens.slice(i, i + 10);
    const outcomes = await Promise.all(batch.map((t) => sendOne(sa, accessToken, t, msg)));
    outcomes.forEach((o, j) => {
      if (o === "ok") {
        result.sent += 1;
        result.delivered.push(batch[j]);
      } else {
        result.failed += 1;
        if (o === "invalid") invalid.push(batch[j]);
      }
    });
  }
  // 안전장치: 대부분이 무효로 나오면 토큰보다 설정 · 메시지 쪽 문제일 가능성이 커서 지우지 않는다.
  const suspicious = tokens.length >= 5 && invalid.length / tokens.length > 0.5;
  if (suspicious) {
    console.error("[push] too many invalid tokens, skip cleanup", { invalid: invalid.length, total: tokens.length });
  } else if (invalid.length > 0) {
    const admin = createAdminSupabaseClient();
    if (admin) {
      for (let i = 0; i < invalid.length; i += 100) {
        const chunk = invalid.slice(i, i + 100);
        const { error } = await admin.from("push_tokens").delete().in("token", chunk);
        if (error) console.error("[push] cleanup failed", { code: error.code });
        else result.removed += chunk.length;
      }
    }
  }
  return result;
}
