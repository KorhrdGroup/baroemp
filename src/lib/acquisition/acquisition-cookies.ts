import type { NextRequest, NextResponse } from "next/server";
import { channelFromReferrer } from "./channels";

export interface AcquisitionTouch {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  landingPage?: string;
  referrer?: string;
  capturedAt: string;
}

const FIRST_TOUCH_COOKIE = "baro_acq_first";
const LAST_TOUCH_COOKIE = "baro_acq_last";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;

/** 유입으로 보지 않는 주소(로그인 처리 · API · 관리자 · 인쇄) */
const IGNORED_PATH = /^\/(?:auth|api|admin|print)(?:\/|$)/;

/** 주소로 들어온 값은 누구나 적을 수 있으므로 줄바꿈 같은 글자를 빼고 길이를 자른다. */
function clean(value: unknown, max = 100): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return v ? v.slice(0, max) : undefined;
}

export interface VisitInput {
  params: URLSearchParams;
  pathname: string;
  referer: string | null;
  host: string | null;
  now?: Date;
}

/**
 * 이 방문이 어디서 왔는지.
 * - tagged: 광고 꼬리표(utm_*)나 광고 자동 표시(구글 gclid · 네이버 n_ad)가 주소에 있다. 나중 방문이라도 새로 적는다.
 * - tagged 가 아니면 바로 앞에 보던 사이트로 알아낸 것. 아무 기록이 없을 때만 적는다(광고 기록을 덮지 않게).
 */
export function readTouch(visit: VisitInput): { touch: AcquisitionTouch; tagged: boolean } | null {
  if (IGNORED_PATH.test(visit.pathname)) return null;
  const { params } = visit;
  const from = channelFromReferrer(visit.referer, visit.host);
  const base = {
    landingPage: visit.pathname.slice(0, 200),
    referrer: from?.host,
    capturedAt: (visit.now ?? new Date()).toISOString(),
  };

  // 광고 도구가 자동으로 붙이는 표시. 구글 gclid, 네이버 n_ad · n_media.
  const paid = params.get("gclid") ? "google" : params.get("n_ad") || params.get("n_media") ? "naver" : undefined;
  const source = clean(params.get("utm_source")) ?? paid;
  // 이름(utm_source · 광고 표시) 없이 다른 꼬리표만 있으면 앞 사이트로 본다. 그것도 모르면 적지 않는다(먼저 잡힌 경로를 빈 값으로 덮지 않게).
  if (UTM_KEYS.some((k) => clean(params.get(k))) && (source || from)) {
    return {
      tagged: Boolean(source),
      touch: {
        utmSource: source ?? from?.source,
        utmMedium: clean(params.get("utm_medium")) ?? (paid ? "cpc" : undefined),
        utmCampaign: clean(params.get("utm_campaign")),
        utmContent: clean(params.get("utm_content")),
        utmTerm: clean(params.get("utm_term")),
        ...base,
      },
    };
  }
  if (paid) return { tagged: true, touch: { utmSource: paid, utmMedium: "cpc", ...base } };
  if (from) return { tagged: false, touch: { utmSource: from.source, utmMedium: from.medium, ...base } };
  return null;
}

/**
 * 방문자의 유입 정보를 first-touch/last-touch 쿠키에 캡처한다 (proxy.ts 에서 매 요청 호출).
 *
 * - first-touch: 아직 쿠키가 없을 때만 기록, 이후 절대 덮어쓰지 않는다.
 * - last-touch: 광고 꼬리표가 있는 요청마다 최신값으로 갱신한다.
 *
 * 요청 쿠키를 먼저 바꿔 같은 요청의 화면 · 활동 기록도 이 값을 읽게 하고, 응답에 같은 값을 붙이는 함수를 돌려준다
 * (다른 화면으로 넘기는 응답에도 붙여야 한다 — 광고 링크가 로그인이 필요한 화면이면 꼬리표가 사라졌다).
 * 가입 시점에 이 쿠키값을 읽어 user_acquisition 을 채운다.
 */
export function captureAcquisitionTouch(request: NextRequest): ((response: NextResponse) => void) | null {
  if (request.method !== "GET") return null;
  const read = readTouch({
    params: request.nextUrl.searchParams,
    pathname: request.nextUrl.pathname,
    referer: request.headers.get("referer"),
    host: request.headers.get("host"),
  });
  if (!read) return null;

  const hasFirst = request.cookies.has(FIRST_TOUCH_COOKIE);
  if (!read.tagged && (hasFirst || request.cookies.has(LAST_TOUCH_COOKIE))) return null;

  const value = JSON.stringify(read.touch);
  const names = hasFirst ? [LAST_TOUCH_COOKIE] : [FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE];
  for (const name of names) request.cookies.set(name, value);
  return (response) => {
    for (const name of names) response.cookies.set(name, value, { path: "/", maxAge: ONE_YEAR_SECONDS, sameSite: "lax" });
  };
}

export function readAcquisitionCookiesServer(getCookie: (name: string) => string | undefined): {
  firstTouch: AcquisitionTouch | null;
  lastTouch: AcquisitionTouch | null;
} {
  // 쿠키는 브라우저에서 고칠 수 있다. 모양이 다르면 버리고 값은 다시 다듬는다(이상한 시각이 DB 저장을 깨뜨리지 않게).
  function parse(raw: string | undefined): AcquisitionTouch | null {
    if (!raw) return null;
    try {
      const v = JSON.parse(raw) as Record<string, unknown> | null;
      if (!v || typeof v !== "object") return null;
      const at = typeof v.capturedAt === "string" ? new Date(v.capturedAt) : null;
      if (!at || Number.isNaN(at.getTime())) return null;
      return {
        utmSource: clean(v.utmSource),
        utmMedium: clean(v.utmMedium),
        utmCampaign: clean(v.utmCampaign),
        utmContent: clean(v.utmContent),
        utmTerm: clean(v.utmTerm),
        landingPage: clean(v.landingPage, 200),
        referrer: clean(v.referrer, 200),
        capturedAt: at.toISOString(),
      };
    } catch {
      return null;
    }
  }
  return {
    firstTouch: parse(getCookie(FIRST_TOUCH_COOKIE)),
    lastTouch: parse(getCookie(LAST_TOUCH_COOKIE)),
  };
}

export { FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE };
