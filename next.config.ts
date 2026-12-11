import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 이력서 PDF(내 메일로 보내기, services/resume-pdf.service.ts) — 서버 크롬은 묶지 않고 node_modules 그대로 쓴다
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // 크롬 압축 파일(bin)은 import 로 따라가지 않아 직접 넣는다. 이 주소의 서버 함수에만(다른 함수가 무거워지지 않게)
  outputFileTracingIncludes: {
    "/api/resume/*/mail": ["./node_modules/@sparticuz/chromium/bin/**"],
  },
};

export default nextConfig;
