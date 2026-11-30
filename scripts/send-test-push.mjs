#!/usr/bin/env node
/**
 * 앱 푸시 시험 발송. 가장 최근에 등록된 기기(push_tokens) N 대에 알림 한 통을 보낸다.
 *
 *   node --env-file=.env.local scripts/send-test-push.mjs            # 최근 1대
 *   node --env-file=.env.local scripts/send-test-push.mjs 3 /jobs    # 최근 3대, 누르면 /jobs 로
 *
 * 필요한 환경변수: FIREBASE_SERVICE_ACCOUNT(서비스 계정 JSON 한 줄), NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 * 실제 발송 로직은 src/lib/push/fcm.ts 와 같다(서버 전용 모듈이라 여기서는 짧게 다시 썼다).
 */
import { sign } from "node:crypto";

const count = Number(process.argv[2] ?? 1) || 1;
const url = process.argv[3] ?? "/";

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? "null");
if (!sa?.private_key) {
  console.error("FIREBASE_SERVICE_ACCOUNT 가 없습니다.");
  process.exit(1);
}
const key = sa.private_key.replace(/\\n/g, "\n");

const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const rows = await fetch(
  `${supaUrl}/rest/v1/push_tokens?select=token,platform,user_id&order=last_seen_at.desc&limit=${count}`,
  { headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` } },
).then((r) => r.json());
if (!Array.isArray(rows) || rows.length === 0) {
  console.error("등록된 기기가 없습니다.");
  process.exit(1);
}

const now = Math.floor(Date.now() / 1000);
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const input = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
  iss: sa.client_email,
  scope: "https://www.googleapis.com/auth/firebase.messaging",
  aud: "https://oauth2.googleapis.com/token",
  iat: now,
  exp: now + 3600,
})}`;
const assertion = `${input}.${sign("RSA-SHA256", Buffer.from(input), key).toString("base64url")}`;
const oauth = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
}).then((r) => r.json());
if (!oauth.access_token) {
  console.error("구글 인증 실패:", oauth.error);
  process.exit(1);
}

for (const row of rows) {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${oauth.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token: row.token,
        notification: { title: "한평생 바로취업", body: "푸시 알림 시험이에요. 누르면 앱이 열려요." },
        data: { url },
        android: { priority: "high", notification: { icon: "ic_stat_notify", color: "#2469FF" } },
        apns: { payload: { aps: { sound: "default" } } },
      },
    }),
  });
  const body = await res.json().catch(() => ({}));
  console.log(row.platform, row.user_id ? "(회원)" : "(비회원)", res.ok ? "보냄" : `실패 ${res.status} ${body?.error?.status ?? ""}`);
}
