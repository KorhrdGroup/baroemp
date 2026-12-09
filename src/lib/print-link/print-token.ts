import { createHmac, timingSafeEqual } from "node:crypto";

/*
  앱 "PDF로 저장"의 일회용 인쇄 주소(/print/{토큰}) 토큰. 서버에서만 쓴다(node:crypto).

  앱 웹뷰는 인쇄창(window.print)을 열지 못한다. 그래서 옛 앱 빌드는 휴대폰 기본 브라우저로 인쇄 화면을 연다.
  그 브라우저에는 앱의 로그인 쿠키가 없으므로, 로그인한 주인이 앱에서 누를 때 서버가 "이 회원의 이 문서를 10분 동안 보여도 된다"는
  서명 값을 만들어 주소에 담는다. 인쇄 화면은 서명 · 만료 · 그 회원의 문서인지를 다시 확인한 뒤에만 그린다.

  - 토큰 = base64url(JSON {k 종류, i 문서 id, u 회원 id, e 만료(초)}) + "." + base64url(HMAC-SHA256(키, 앞부분))
  - 주소에 그대로 남으므로 이름 · 전화번호 같은 개인정보는 넣지 않는다(id 만). 수명은 10분.
  - 키는 새 환경변수를 만들지 않고 서버 비밀값에서 용도 문자열로 파생한다(print-link-key.ts). 함수는 키를 받아 시험하기 쉽게 둔다.
*/

export type PrintKind = "resume" | "cover-letter";

export interface PrintTokenPayload {
  kind: PrintKind;
  /** 이력서 · 자기소개서 id */
  id: string;
  /** 주인 회원 id */
  userId: string;
  /** 만료 시각(ms) */
  expiresAt: number;
}

/** 인쇄 주소 수명: 10분 */
export const PRINT_TOKEN_TTL_MS = 10 * 60 * 1000;

const KIND_CODE: Record<PrintKind, string> = { resume: "r", "cover-letter": "c" };
const CODE_KIND: Record<string, PrintKind> = { r: "resume", c: "cover-letter" };
/** id 모양(uuid · 테스트용 mock id). 주소에 들어가는 값이라 좁게 받는다 */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function sign(body: string, key: Buffer): string {
  return createHmac("sha256", key).update(body).digest("base64url");
}

/** 토큰 만들기. now 는 시험용(기본 지금) */
export function createPrintToken(input: { kind: PrintKind; id: string; userId: string }, key: Buffer, now: number = Date.now()): string {
  if (!ID_RE.test(input.id) || !ID_RE.test(input.userId)) throw new Error("인쇄 주소를 만들 수 없는 id 입니다.");
  const exp = Math.floor((now + PRINT_TOKEN_TTL_MS) / 1000);
  const body = Buffer.from(JSON.stringify({ k: KIND_CODE[input.kind], i: input.id, u: input.userId, e: exp })).toString("base64url");
  return `${body}.${sign(body, key)}`;
}

export type PrintTokenCheck = { ok: true; payload: PrintTokenPayload } | { ok: false; reason: "malformed" | "bad-signature" | "expired" };

/** 토큰 확인: 모양 → 서명 → 만료 순. 회원 · 문서가 맞는지는 문서를 읽은 뒤 ownsPrintTarget 으로 본다 */
export function verifyPrintToken(token: string, key: Buffer, now: number = Date.now()): PrintTokenCheck {
  if (typeof token !== "string" || token.length > 600) return { ok: false, reason: "malformed" };
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, reason: "malformed" };
  const [body, mac] = parts;

  const expected = Buffer.from(sign(body, key));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "bad-signature" };

  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const p = raw as { k?: unknown; i?: unknown; u?: unknown; e?: unknown };
  const kind = typeof p.k === "string" ? CODE_KIND[p.k] : undefined;
  if (!kind || typeof p.i !== "string" || !ID_RE.test(p.i) || typeof p.u !== "string" || !ID_RE.test(p.u) || typeof p.e !== "number" || !Number.isFinite(p.e)) {
    return { ok: false, reason: "malformed" };
  }
  const expiresAt = p.e * 1000;
  if (now >= expiresAt) return { ok: false, reason: "expired" };
  return { ok: true, payload: { kind, id: p.i, userId: p.u, expiresAt } };
}

/** 읽어 온 문서가 토큰의 회원 것인지(지운 문서 · 다른 회원 문서면 false) */
export function ownsPrintTarget(payload: PrintTokenPayload, doc: { userId: string } | null | undefined): boolean {
  return Boolean(doc && doc.userId === payload.userId);
}
