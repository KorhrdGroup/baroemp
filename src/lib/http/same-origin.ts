/** 다른 사이트에서 몰래 보낸 요청이 아닌가(route handler 용 — 서버 액션과 달리 Next 가 대신 봐 주지 않는다) */
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  try {
    const host = new URL(origin).host;
    return host === new URL(request.url).host || host === request.headers.get("host");
  } catch {
    return false;
  }
}
