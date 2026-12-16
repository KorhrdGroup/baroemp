import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PolicyArticle } from "@/components/common/policy-article";
import { LOCATION_TERMS_EFFECTIVE_DATE, LocationTermsBody } from "@/components/common/location-terms-body";

export const metadata: Metadata = pageMetadata({
  title: "위치기반서비스 이용약관 | 한평생 바로취업",
  description: "한평생 바로취업 일자리 지도 등 위치기반서비스의 이용약관입니다.",
  path: "/location-terms",
});

/** 위치기반서비스 이용약관(위치정보법). 본문은 동의 창 · 동의 화면의 "보기"와 같은 글(components/common/location-terms-body.tsx). */
export default function LocationTermsPage() {
  return (
    <PolicyArticle title="위치기반서비스 이용약관" effectiveDate={LOCATION_TERMS_EFFECTIVE_DATE}>
      <LocationTermsBody />
    </PolicyArticle>
  );
}
