/**
 * proxy(src/proxy.ts)가 요청마다 붙이는 "지금 경로 + 쿼리" 머리글. (site)/layout 이 필수 동의 화면으로 보낼 때 돌아올 곳(next)으로 쓴다.
 * 바깥에서 같은 이름을 보내도 proxy 가 덮어쓴다.
 */
export const REQUEST_PATH_HEADER = "x-baro-path";
