"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { consentRedirectPath, isConsentExemptPath } from "@/lib/consent/consent-gate";

/*
  필수 동의 화면으로 보내기 — 화면 이동 쪽. (site)/layout 이 "동의가 필요한 로그인 회원"일 때만 둔다.
  레이아웃은 처음 열 때(전체 불러오기 · 새로고침)만 서버에서 다시 그려져 서버 리다이렉트는 그때만 걸린다.
  화면 안에서 링크로 옮겨 다닐 때(레이아웃은 그대로)도 같은 규칙으로 /consent 로 보낸다.
  동의를 저장하면 액션이 레이아웃을 다시 그리게 해(revalidatePath) 이 부품이 빠진다.
*/
export function ConsentGate() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || isConsentExemptPath(pathname)) return;
    // 화면 안 이동(router.replace)이면 레이아웃이 그대로라, 다른 탭에서 이미 동의한 경우
    // /consent → 원래 화면 → /consent 로 끝없이 돈다(리뷰 12-10). 전체를 다시 불러 레이아웃을 새로 그린다.
    window.location.replace(consentRedirectPath(`${pathname}${window.location.search}`));
  }, [pathname]);
  return null;
}
