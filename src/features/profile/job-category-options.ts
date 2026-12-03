/**
 * 취업 프로필의 희망 직종 선택지(내 정보 수정 · 온보딩).
 * "use client" 파일에 두면 서버 화면(관리자 회원 목록)이 값을 못 읽어서 따로 둔다.
 */
export const JOB_CATEGORY_OPTIONS: { code: string; label: string }[] = [
  { code: "care_worker", label: "요양보호사·돌봄" },
  { code: "social_worker", label: "사회복지사" },
  { code: "office_admin", label: "사무·행정직" },
  { code: "facility_cleaning", label: "시설관리·미화" },
  { code: "hospital_companion", label: "병원동행·간병" },
  { code: "logistics_driver", label: "배송·운전직" },
  { code: "other", label: "기타" },
];

/** 지원금 진단의 희망 직종 선택지. 프로필보다 넓다(교육 · 조리 · IT 등). 첫 값이 회원의 "관심 직업"이 되기도 한다. */
export const SUPPORT_JOB_CATEGORY_OPTIONS: { code: string; label: string }[] = [
  { code: "care_worker", label: "요양보호·돌봄" },
  { code: "social_worker", label: "사회복지" },
  { code: "hospital_companion", label: "병원동행·간병" },
  { code: "education", label: "교육·보육·강사" },
  { code: "counselor", label: "상담 (심리·직업)" },
  { code: "office_admin", label: "사무·행정" },
  { code: "customer_service", label: "고객센터·콜센터" },
  { code: "retail_sales", label: "매장판매·서비스" },
  { code: "cook", label: "조리·급식" },
  { code: "beauty", label: "미용·뷰티" },
  { code: "security", label: "경비·보안" },
  { code: "facility_cleaning", label: "시설관리·미화" },
  { code: "logistics_driver", label: "배송·운전" },
  { code: "production", label: "생산·제조" },
  { code: "it", label: "IT·컴퓨터" },
  { code: "other", label: "기타 / 잘 모르겠어요" },
];

// 프로필 이름을 먼저 쓰고, 지원금 진단에만 있는 코드는 그쪽 이름으로 채운다.
const LABEL_BY_CODE = new Map([...SUPPORT_JOB_CATEGORY_OPTIONS, ...JOB_CATEGORY_OPTIONS].map((o) => [o.code, o.label]));

/**
 * 회원 "관심 직업" 값을 사람이 읽는 이름으로. "care_worker" → "요양보호사·돌봄".
 * 값은 직종 코드일 수도, 이미 직업 이름("요양보호사")일 수도 있어서 모르는 값은 그대로 돌려준다.
 * (lib/labels 의 labelJobCategory 는 모르면 비운다 - 이름이 겹치지 않게 따로 짓는다)
 */
export function labelInterest(value: string): string {
  return LABEL_BY_CODE.get(value) ?? value;
}
