"use client";

import { useEffect } from "react";

/** 창 이름에 적어 두는 값의 앞머리. 뒤에 보던 시안 주소가 붙는다. */
export const MARK = "zz-home:";
/** 시안마다 마지막으로 보던 공고 목록 주소(sessionStorage). 공고 상세의 "일자리 찾기"로 돌아올 때 쓴다. */
export const LIST_KEY = "zz-home-list:";

/**
 * 보던 시안을 기억한다. 실제 화면(일자리 · 지원금 …)의 홈 탭 · 로고는 모두 "/" 로 가므로,
 * 쿠키가 있으면 next.config 가 "/" 를 /zz-home/back 으로 돌리고 거기서 이 값을 읽어 되돌아온다.
 * 쿠키는 나란히 놓은 네 화면이 함께 쓰는 값이라, 어느 시안인지는 화면마다 따로인 창 이름(window.name)에 적는다.
 */
export function RememberVariant({ path, home = false }: { path: string; home?: boolean }) {
  useEffect(() => {
    window.name = MARK + path;
    document.cookie = "zz-home=1; path=/; samesite=lax";
    // 홈으로 돌아오면 목록 조건을 잊는다 - 앞사람이 고른 조건이 다음 사람 테스트에 남지 않게.
    if (home) sessionStorage.removeItem(LIST_KEY + path);
  }, [path, home]);
  return null;
}
