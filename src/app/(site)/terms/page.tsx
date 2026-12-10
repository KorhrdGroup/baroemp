import type { Metadata } from "next";
import { PolicyArticle } from "@/components/common/policy-article";
import { TermsBody } from "@/components/common/terms-body";

export const metadata: Metadata = {
  title: "이용약관 | 한평생 바로취업",
};

/** 한평생그룹 공통 이용약관 (hanyouhak.com 시행문서 기준, 2026-04-14 시행). */
export default function TermsPage() {
  return (
    <PolicyArticle title="이용약관" effectiveDate="2026년 4월 14일">
      <TermsBody />
    </PolicyArticle>
  );
}
