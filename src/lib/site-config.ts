/**
 * 사이트 전역 내비게이션/설정 정보.
 * 배열 기반으로 관리해 향후 "취업교육" 등 신규 메뉴 추가가 쉬운 구조로 유지한다.
 */
export const siteConfig = {
  name: "한평생 바로취업",
  description: "중장년의 새로운 시작, 한평생 함께합니다",
};

/**
 * 검색엔진에 알리는 운영 주소(사이트맵 · robots.txt). www 가 붙은 쪽이 대표 주소다.
 * NEXT_PUBLIC_SITE_URL 은 미리보기 배포에서 다른 값일 수 있어 여기서는 쓰지 않는다.
 */
export const SITE_ORIGIN = "https://www.job24.co.kr";

/** 고객센터(/support) 연락처. 메일은 푸터 사업자 정보와 같은 주소. */
export const customerCenter = {
  phone: "02-2135-6513",
  email: "korhrdpartners@naver.com",
  hours: "평일 09:00 - 18:00",
  closed: "주말 · 공휴일 휴무",
};

export interface NavItem {
  label: string;
  href: string;
}

export const mainNavItems: NavItem[] = [
  { label: "직업진단", href: "/assessment" },
  { label: "일자리찾기", href: "/jobs" },
  { label: "지원금찾기", href: "/benefits" },
  { label: "이력서 첨삭", href: "/resume" }, // 푸터에서는 "이력서·자소서 첨삭" (가로 여유가 있어 전체 명칭 사용)
  // 취업컨설팅은 공개 전이라 숨겨 둔다. 열 때 아래 주석을 풀면 된다 (푸터도 같이).
  // { label: "취업컨설팅", href: "/consulting" },
];

export const footerServiceLinks: NavItem[] = [
  { label: "직업진단", href: "/assessment" },
  { label: "일자리찾기", href: "/jobs" },
  { label: "지원금찾기", href: "/benefits" },
  { label: "이력서·자소서 첨삭", href: "/resume" },
  // { label: "취업컨설팅", href: "/consulting" },
  // 직원을 구하는 사장님 입구(로그인 전에는 사장님 보드 소개가 열린다).
  { label: "사장님 보드", href: "/employer" },
];

export const footerCompanyLinks: NavItem[] = [
  { label: "고객센터", href: "/support" },
  { label: "이용약관", href: "/terms" },
  { label: "개인정보처리방침", href: "/privacy" },
];
