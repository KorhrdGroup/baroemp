import { NextResponse, type NextRequest } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { eventSourceFromUserAgent } from "@/lib/activity/ui-event-source";
import { readAcquisitionCookiesServer } from "@/lib/acquisition/acquisition-cookies";
import { isLinkBot } from "@/lib/acquisition/store-links";
import { HOME_AB_VARIANT_PATTERN } from "@/lib/experiments/home-ab";

/**
 * 화면 이동 · 버튼 누름 · 알림 열기 기록 (UiEventTracker 가 sendBeacon 으로 보낸다).
 * - 서버 액션이 아니라 이 주소로 받는다: 서버 액션은 한 화면에서 차례로 하나씩 처리돼, 기록이 찜 · 저장 같은 진짜 단추를 늦춘다.
 * - 쌓는 곳은 ui_events(activity_events 와 따로) — 양이 많아도 점수 · 통계 계산의 "최근 N건"을 밀어내지 않게.
 * - 누구인지는 세션(JWT, getClaims)으로 정한다. 비회원은 브라우저의 anonymous_id(형식 검사).
 * - 웹 · 앱 구분은 User-Agent 로.
 * - 같은 사람 1분 120건, 비회원은 IP 당 1분 300건까지만 받는다(서버 인스턴스마다 따로 센다 — 대량 공격 방어는 아니고 실수 · 장난 막기).
 * - A/B 그룹(variant, 예: home:b)이 오면 함께 남긴다(lib/experiments/home-ab.ts). 정해진 모양만 받는다.
 * - 무엇이 실패해도 204 로 끝낸다(기록 때문에 화면이 영향받지 않게).
 */

const TYPES = new Set(["screen_viewed", "ui_clicked", "push_opened"]);
// 비회원 ID: 보통 UUID, 옛 브라우저 · https 가 아닌 주소에서는 anon-<시각>-<난수> (src/lib/anonymous/anonymous-id.ts).
const ANON_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|anon-\d{10,16}-[a-z0-9]{4,16})$/i;
/** 비회원은 요청마다 새 ID 를 만들어 제한을 피할 수 있어 IP 로도 센다(한 IP 뒤 여러 사람을 생각해 넉넉히). */
const ANON_IP_LIMIT_PER_MINUTE = 300;
const LIMIT_PER_MINUTE = 120;
/** 푸시 발송 기록 번호(push_campaigns.id, uuid). 알림을 열 때 앱이 함께 보낸다. */
const CAMPAIGN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const buckets = new Map<string, { windowStart: number; count: number }>();

function allow(key: string, limit = LIMIT_PER_MINUTE): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now - b.windowStart > 60_000) {
    // 키가 너무 많이 쌓이면 지난 창(1분 넘은 것)만 지운다 — 한꺼번에 비우면 모두의 숫자가 0이 된다.
    if (buckets.size > 5000) for (const [k, v] of buckets) if (now - v.windowStart > 60_000) buckets.delete(k);
    buckets.set(key, { windowStart: now, count: 1 });
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}

function clip(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const v = value.replace(/\s+/g, " ").trim();
  return v ? v.slice(0, max) : null;
}

/** 우리 사이트 경로만, 쿼리 · 해시는 버린다(검색어 같은 입력값이 섞이지 않게). */
function clipPath(value: unknown): string | null {
  const v = clip(value, 300);
  if (!v || !v.startsWith("/") || v.startsWith("//")) return null;
  return v.split(/[?#]/)[0].slice(0, 200);
}

/** 단추 글자에 섞일 수 있는 이메일 · 전화번호는 가린다. */
function maskPersonal(value: string | null): string | null {
  if (!value) return value;
  return value
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[이메일]")
    .replace(/0\d{1,2}[-.\s]?[\d*]{3,4}[-.\s]?[\d*]{4}/g, "[번호]");
}

function isSameSite(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  try {
    if (!isSameSite(request)) return done;
    // 검색 로봇 · 자동 점검은 방문자로 세지 않는다.
    if (isLinkBot(request.headers.get("user-agent"))) return done;
    const body = JSON.parse(await request.text()) as Record<string, unknown>;
    const eventType = typeof body.eventType === "string" ? body.eventType : "";
    if (!TYPES.has(eventType)) return done;

    const supabase = await createServerSupabaseClient();
    const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : undefined;
    const userId = typeof claims?.sub === "string" ? claims.sub : null;
    const anonymousId = !userId && typeof body.anonymousId === "string" && ANON_ID.test(body.anonymousId) ? body.anonymousId : null;
    if (!userId && !anonymousId) return done;

    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
    if (userId ? !allow(`u:${userId}`) : !allow(`a:${anonymousId}`) || !allow(`ip:${ip}`, ANON_IP_LIMIT_PER_MINUTE)) return done;

    const admin = createAdminSupabaseClient();
    if (!admin) return done;
    const row = {
      user_id: userId,
      anonymous_id: anonymousId,
      event_type: eventType,
      path: clipPath(body.path),
      from_path: clipPath(body.from),
      target: clipPath(body.target),
      label: maskPersonal(clip(body.label, 40)),
      zone: clip(body.zone, 40),
      source: eventSourceFromUserAgent(request.headers.get("user-agent")),
    };
    // 알림 열기면 어느 푸시였는지도 남긴다(관리자 > 앱 푸시의 푸시별 반응).
    const campaignId =
      eventType === "push_opened" && typeof body.campaignId === "string" && CAMPAIGN_ID.test(body.campaignId) ? body.campaignId : null;
    const variant = typeof body.variant === "string" && HOME_AB_VARIANT_PATTERN.test(body.variant) ? body.variant : null;
    // 유입 경로(광고 꼬리표 · 앞 사이트). 둘러보고만 간 방문자도 "어디서 왔나"에 잡히게.
    const { firstTouch, lastTouch } = readAcquisitionCookiesServer((n) => request.cookies.get(n)?.value);
    const utmSource = (lastTouch ?? firstTouch)?.utmSource;
    const extra: { push_campaign_id?: string; variant?: string } = {};
    if (campaignId) extra.push_campaign_id = campaignId;
    if (variant) extra.variant = variant;
    // 열(push_campaign_id 0108, variant 0127, utm_source 0130)이 아직 없으면 그것 없이라도 기록은 남긴다.
    const attempts: Record<string, unknown>[] = [];
    if (utmSource) attempts.push({ ...row, ...extra, utm_source: utmSource });
    if (campaignId || variant) attempts.push({ ...row, ...extra });
    attempts.push(row);
    for (const attempt of attempts) {
      const { error } = await admin.from("ui_events").insert(attempt);
      if (!error) break;
    }
  } catch {
    /* 기록 실패는 무시한다 */
  }
  return done;
}
