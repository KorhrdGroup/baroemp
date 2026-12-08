import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/site-config";

/*
  robots.txt — 검색 로봇이 들어가지 않을 곳을 알린다(막는 장치가 아니라 안내다. 실제 보호는 로그인 · 관리자 검사).
  - 관리자 · API · 로그인 콜백 · 시안(draft*) 화면
  - 회원 개인 화면: 마이페이지 · 이력서 · 자기소개서 · 온보딩 · 사장님(채용 담당) 화면
  - 직업진단 · 지원금 진단의 개인 결과(/assessment/result, /benefits/result)
  /jobs · /benefits · /assessment 첫 화면과 일자리 지도는 공개라 열어 둔다.
  일자리 지도는 화면이 뜬 뒤 /api/jobs/map 에서 공고를 받아오므로 그 주소만 API 중에서 열어 둔다
  (막으면 구글이 그려 보는 지도 화면에 공고가 하나도 없다. 로그인 불필요 · 공용 캐시 API).
  로그인 · 회원가입 · 아이디/비밀번호 찾기 · 취업컨설팅은 여기서 막지 않고 각 화면의 robots: { index: false } 로 검색에서 뺀다.
*/
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/api/jobs/map"],
      disallow: [
        "/admin",
        "/api/",
        "/auth/",
        "/draft",
        "/mypage",
        "/resume",
        "/cover-letter",
        "/onboarding",
        "/employer",
        "/assessment/result",
        "/benefits/result",
      ],
    },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
