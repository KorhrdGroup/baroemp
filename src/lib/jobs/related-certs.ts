/*
  앱 공고 상세 "바로취업 합격 분석" 카드 아래 "더 있으면 좋은 자격증"(12/14). 한평생직업훈련 과정 상세로 잇는다.
  공고 제목에 든 말로 먼저 고르고, 모자라면 직종 묶음(job-category-groups)으로 채운다. 관련 과정이 없는 직종은 빈 목록(칸을 숨긴다).
*/

export const RELATED_CERT_LIMIT = 3;

export interface RelatedCert {
  name: string;
  href: string;
}

/** slug: 한평생직업훈련 과정 주소(/courses/{이름})의 이름. 사이트에 올라 있는 이름 그대로여야 열린다(12/14 모두 확인). */
const RULES: { slug: string; title?: RegExp; groups?: string[] }[] = [
  // 제목의 말이 여러 과정에 걸리면 위에 있는 것이 먼저 나온다
  { slug: "병원동행매니저 1급", title: /병원\s?동행|동행\s?매니저/, groups: ["nurse_assistant"] },
  { slug: "간병사 1급", title: /간병/ },
  { slug: "생활지원사 1급", title: /생활\s?지원사/, groups: ["social_worker"] },
  { slug: "산모신생아건강관리사 1급", title: /산모|신생아|산후/ },
  { slug: "산후관리사 1급", title: /산후/ },
  { slug: "노인돌봄생활지원사 1급", title: /노인\s?돌봄/, groups: ["care_worker"] },
  { slug: "실버인지활동지도사 1급", title: /인지\s?(?:활동|지도|재활)|주간\s?보호/, groups: ["care_worker"] },
  { slug: "실버케어지도사 1급", groups: ["care_worker"] },
  { slug: "노인심리상담사 1급", groups: ["social_worker"] },
  { slug: "가족상담사 1급", title: /가족\s?(?:상담|센터)/, groups: ["social_worker"] },
  { slug: "심리상담사 1급", title: /심리\s?상담/ },
  { slug: "병원원무행정전문가 1급", title: /원무/, groups: ["nurse_assistant"] },
  { slug: "병원코디네이터 1급", title: /코디네이터/, groups: ["nurse_assistant"] },
  { slug: "초등돌봄전담사 1급", title: /초등\s?돌봄|돌봄\s?전담/ },
  { slug: "방과후돌봄교실지도사 1급", title: /방과\s?후|돌봄\s?교실/, groups: ["childcare"] },
  { slug: "베이비시터 1급", title: /베이비\s?시터|아이\s?돌봄|아이\s?돌보미/, groups: ["childcare"] },
  { slug: "등하원보호사", title: /등\s?하원|통학/, groups: ["childcare"] },
  { slug: "방역관리사 1급", title: /방역|소독/, groups: ["facility_cleaning"] },
  { slug: "집합건물관리사 1급", title: /(?:건물|아파트|빌딩|시설)\s?관리/, groups: ["facility_cleaning"] },
  { slug: "환경관리전문가 1급", title: /환경\s?(?:관리|미화)/, groups: ["facility_cleaning"] },
  { slug: "자원순환관리사", title: /재활용|자원\s?순환|분리\s?수거/ },
  { slug: "정원관리사 1급", title: /정원|조경/ },
  { slug: "세차관리사", title: /세차/ },
  { slug: "바리스타 1급", title: /바리스타|카페|커피/ },
];

const toCert = (slug: string): RelatedCert => ({
  name: slug.replace(/\s*1급$/, ""),
  href: `https://www.korhrd.co.kr/courses/${encodeURIComponent(slug)}`,
});

/** groupKey: findJobCategoryGroup 의 묶음 key */
export function relatedCerts(title: string, groupKey: string | undefined): RelatedCert[] {
  const byTitle = RULES.filter((r) => r.title?.test(title));
  const byGroup = RULES.filter((r) => groupKey && r.groups?.includes(groupKey) && !byTitle.includes(r));
  return [...byTitle, ...byGroup].slice(0, RELATED_CERT_LIMIT).map((r) => toCert(r.slug));
}
