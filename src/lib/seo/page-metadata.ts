import type { Metadata } from "next";
import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/acquisition/store-links";
import { SITE_ORIGIN, customerCenter } from "@/lib/site-config";

/*
  검색엔진(네이버 · 구글)과 카카오톡 · SNS 공유 카드가 읽는 값.
  사이트맵(src/app/sitemap.ts)에 있는 공개 화면만 pageMetadata 로 채운다.
*/
export const SITE_NAME = "한평생 바로취업";
export const SITE_TITLE = "한평생 바로취업 | 중장년 취업 원스톱 플랫폼";
export const SITE_DESCRIPTION =
  "내게 맞는 일자리를 찾고 취업 성공까지 한 번에. 직업진단부터 채용정보, 지원금, 이력서 첨삭, 취업컨설팅까지 함께하는 한평생 바로취업입니다.";
/*
  이미지 파일명은 한글·공백이 없는 og-image.png 사본을 참조한다.
  원본(public/한평생 직업훈련 OG.png)은 그대로 두었고, 크롤러 호환성 때문에 사본을 쓴다.
*/
const OG_IMAGE = "/og-image.png";

/** 공유 카드. 화면에서 openGraph 를 정하면 레이아웃 값이 통째로 바뀌므로(얕은 병합) 이미지 · 사이트 이름까지 매번 다 채운다. */
export function shareMetadata(title: string, description: string, url?: string): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: {
      type: "website",
      title,
      description,
      url,
      siteName: SITE_NAME,
      locale: "ko_KR",
      images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: "한평생 바로취업 - 중장년 취업 원스톱 플랫폼" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE] },
  };
}

/**
 * 공개 화면 하나의 제목 · 설명 · 대표 주소(canonical) · 공유 카드.
 * 대표 주소는 화면마다 따로 준다. 루트 레이아웃에 두면 모든 화면이 홈을 대표 주소로 물려받아 홈만 남고 검색에서 빠진다.
 * 검색 조건이 붙은 주소(/jobs?region=…)도 대표 주소는 조건 없는 주소다.
 */
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  const url = path === "/" ? SITE_ORIGIN : `${SITE_ORIGIN}${path}`;
  return { title, description, alternates: { canonical: url }, ...shareMetadata(title, description, url) };
}

/**
 * 같은 운영자의 공식 채널. 검색엔진이 사이트와 채널을 한 곳으로 묶어 읽는다.
 * 실제로 열리는 공식 주소만 넣는다. 구글 플레이는 게시된 뒤에, 블로그 · 인스타그램 · 유튜브는 공식 계정이 정해지면 넣는다.
 */
const OFFICIAL_CHANNELS = [APP_STORE_URL, ...(PLAY_STORE_URL ? [PLAY_STORE_URL] : [])];

/** 홈에 싣는 사이트 · 운영자 정보(schema.org JSON-LD). 화면에는 보이지 않는다. 연락처는 고객센터(site-config)와 같은 값을 쓴다. */
export const siteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_ORIGIN}/#organization`,
      name: SITE_NAME,
      alternateName: "바로취업",
      url: SITE_ORIGIN,
      logo: `${SITE_ORIGIN}/apple-icon.png`,
      description: SITE_DESCRIPTION,
      email: customerCenter.email,
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer service",
        telephone: `+82-${customerCenter.phone.replace(/^0/, "")}`,
        availableLanguage: "Korean",
      },
      sameAs: OFFICIAL_CHANNELS,
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_ORIGIN}/#website`,
      name: SITE_NAME,
      alternateName: "바로취업",
      url: SITE_ORIGIN,
      inLanguage: "ko-KR",
      publisher: { "@id": `${SITE_ORIGIN}/#organization` },
    },
  ],
};
