import type { Metadata } from "next";
import Link from "next/link";
import { Article, PolicyArticle } from "@/components/common/policy-article";
import { EMPLOYER_RULES_SECTIONS } from "@/features/employer/employer-rules-content";

export const metadata: Metadata = {
  title: "사장님 이용 규칙 | 한평생 바로취업",
};

/**
 * 사장님 이용 규칙(이용약관 제 8조를 사장님 눈높이로 줄인 것). 사업자 등록 · 공고 저장 때 [필수]로 동의받는다
 * (employer_businesses.rules_agreed_at · rules_version = EMPLOYER_RULES_VERSION). 본문은 employer-rules-content.ts —
 * 문구를 바꾸면 EMPLOYER_RULES_VERSION 을 올린다.
 * 로그인 없이도 볼 수 있다(PUBLIC_LANDING_PATHS).
 */
export default function EmployerRulesPage() {
  return (
    <PolicyArticle title="사장님 이용 규칙" effectiveDate="2026년 12월 10일">
      {EMPLOYER_RULES_SECTIONS.map((sec) => (
        <Article key={sec.heading} heading={sec.heading}>
          <ul>
            {sec.items.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ul>
        </Article>
      ))}
      <p>
        자세한 내용은{" "}
        <Link href="/terms#posts" className="font-semibold text-baro-blue-600 underline underline-offset-2">
          이용약관 제 8조(구인 공고 등 게시물)
        </Link>
        를 따라요. 문의: 고객센터 02-2135-6513
      </p>
    </PolicyArticle>
  );
}
