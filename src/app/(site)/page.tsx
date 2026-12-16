import type { Metadata } from "next";
import { AppHome } from "@/features/app-ui/app-home";
import { AppHomeB } from "@/features/app-ui/app-home-b";
import { Draft3Home } from "@/features/home-draft3/draft3-home";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { appHomeVariant } from "@/lib/experiments/home-ab-server";
import { SITE_DESCRIPTION, SITE_TITLE, pageMetadata, siteJsonLd } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({ title: SITE_TITLE, description: SITE_DESCRIPTION, path: "/" });

/*
  홈은 디자인 리뉴얼 셋째 시안(/draft3)으로 바꿨다. 본문은 Draft3Home 한 곳에 두고 /draft3 과 같이 쓴다.
  공고 수 · 추천 공고 · 지원사업 소식은 load-home-data 가 프로세스 안에 10분씩 기억해, 방문마다 새로 세지 않는다.
  앱(바로취업 앱) 안에서 열면 앱 전용 홈(AppHome)을 보인다. 모바일웹은 Draft3Home 그대로.
  앱 홈은 A/B 테스트 중이면 그룹에 따라 A(AppHome) · B(AppHomeB)로 나뉜다(lib/experiments/home-ab.ts, 꺼져 있으면 모두 기본 홈 — 12-11부터 B안으로 출시).
*/
export default async function HomePage() {
  if (await isAppRequest()) return (await appHomeVariant()) === "b" ? <AppHomeB /> : <AppHome />;
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd).replace(/</g, "\\u003c") }}
      />
      <Draft3Home />
    </>
  );
}
