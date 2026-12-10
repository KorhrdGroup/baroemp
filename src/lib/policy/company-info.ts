/*
  약관 · 방침 문서가 함께 쓰는 사업자 · 책임자 정보.
  - 사업자: 푸터 사업자 정보(components/layout/site-footer.tsx)와 같은 값.
  - 개인정보 보호책임자: 개인정보처리방침 제26조와 같은 값. 위치정보관리책임자도 같은 사람으로 둔다(위치기반서비스 이용약관).
  값을 바꾸면 두 문서가 함께 바뀐다.
*/

export const COMPANY_INFO = {
  name: "한평생그룹",
  ceo: "양병웅",
  businessNumber: "227-88-03196",
  address: "서울특별시 도봉구 마들로13길 61, 씨드큐브 창동 B동 9층 905, 906호",
  email: "korhrdpartners@naver.com",
  /** 고객센터(lib/site-config.ts customerCenter.phone) */
  phone: "02-2135-6513",
} as const;

export const PRIVACY_OFFICER = {
  name: "양병웅",
  email: "korhrdpartners@gmail.com",
  phone: "02-2135-9249",
} as const;

/** 위치기반서비스사업 신고번호. 방송통신위원회 신고를 마치면 적는다. */
export const LOCATION_BUSINESS_REPORT_NUMBER = "신고 후 기재";
