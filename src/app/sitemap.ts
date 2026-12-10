import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/site-config";

/*
  사이트맵(/sitemap.xml) — 네이버 서치어드바이저 · 구글 서치콘솔에 제출한다.
  로그인 없이 열리는 공개 화면만 넣는다.
  - 공고 상세(/jobs/{id}) · 지원금 상세(/benefits/{id})는 로그인을 요구해(페이지의 requireUser)
    검색 로봇이 열면 로그인 화면으로 넘어간다. 넣으면 "열리지 않는 주소"로 잡히므로 뺐다.
    상세를 검색에 노출하려면 먼저 상세를 비로그인에 열어야 한다.
  - 로그인 · 회원가입 · 아이디 찾기 같은 계정 화면은 검색에 보일 필요가 없어 뺐다.
  - 취업컨설팅(/consulting)은 메뉴에서 숨긴 공개 전 화면이라 뺐다. 메뉴에 열 때 여기에도 넣는다.
*/
const PUBLIC_PAGES: { path: string; changeFrequency: "daily" | "weekly" | "monthly" | "yearly"; priority: number }[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/jobs", changeFrequency: "daily", priority: 0.9 },
  { path: "/jobs/map", changeFrequency: "daily", priority: 0.8 },
  { path: "/benefits", changeFrequency: "weekly", priority: 0.8 },
  { path: "/assessment", changeFrequency: "monthly", priority: 0.8 },
  { path: "/support", changeFrequency: "monthly", priority: 0.5 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.2 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.2 },
  { path: "/location-terms", changeFrequency: "yearly", priority: 0.2 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map(({ path, changeFrequency, priority }) => ({
    url: path === "/" ? SITE_ORIGIN : `${SITE_ORIGIN}${path}`,
    changeFrequency,
    priority,
  }));
}
