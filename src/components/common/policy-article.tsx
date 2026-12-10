import type { ReactNode } from "react";
import { PageHead } from "@/components/layout/page-head";

/** 약관/방침 페이지 공용 레이아웃. 조문(제N조) 구조의 긴 문서를 읽기 좋게 표시한다. */
export function PolicyArticle({
  title,
  effectiveDate,
  children,
}: {
  title: string;
  effectiveDate: string;
  children: ReactNode;
}) {
  return (
    // 흰 머리 아래 회색 바탕에 흰 카드(테두리 · 그림자 없음). /draft3 색 구성 (globals.css .draft3-theme).
    // 카드 폭은 머리(제목)와 같은 max-w-7xl - 좁은 가운데 칸이면 제목과 왼쪽 선이 어긋나고 화면이 비어 보였다.
    <div className="draft3-theme page-gray">
      {/* 앱(.ah-app)은 위쪽 줄이 ← 뒤로 + 제목이라 웹의 "홈 › 이용약관" 위치 줄을 감춘다 */}
      <PageHead
        crumbs={[{ label: title }]}
        title={title}
        description={`시행일자: ${effectiveDate}`}
        className="in-[.ah-app]:[&_nav]:hidden"
      />
      <div className="bg-baro-page">
      <div className="mx-auto max-w-7xl px-4.5 pt-10 pb-20 lg:px-8">
        <div className="max-w-4xl space-y-7 rounded-card bg-white p-6 text-body-2 leading-7 font-medium break-keep text-slate-700 sm:p-10 [&_h2]:text-body-1 [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h2]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">
          {children}
        </div>
      </div>
      </div>
    </div>
  );
}

/** id: 다른 화면이 조항으로 바로 보낼 때(예: AI 동의 창 "자세히 보기" → /privacy#ai-overseas-transfer). 위 고정 머리에 가리지 않게 띄운다. */
export function Article({ heading, id, children }: { heading: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className={id ? "scroll-mt-24" : undefined}>
      <h2>{heading}</h2>
      {children}
    </section>
  );
}
