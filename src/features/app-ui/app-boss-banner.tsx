import { ChevronRight } from "lucide-react";
import { AppArt } from "./app-art";
import { AppLoginLink } from "./app-login-sheet";

/*
  모드 바꾸기 배너(확정안 boss.tsx BossBanner, 12/10). 마이 아래쪽(사장님 모드로)과 사장님 더보기 아래쪽(구직자 모드로)이 같은 모양.
  진한 카드에 3D 그림, 누르면 그 모드 첫 화면으로(/employer · /mypage). 모드는 기억하지 않는다(정책 8 — 앱을 다시 켜면 구직자 화면).
  손님이 누르면 로그인 시트(reason employer, 로그인 뒤 사장님 홈). 큰 글씨: 그림 · 틈을 줄여 한 줄에.
  "use client" 를 붙이지 않아 서버 화면(앱 마이)과 브라우저 화면(사장님 더보기) 어디서나 쓴다.
*/
export function BossBanner({ to = "boss" }: { to?: "boss" | "seeker" }) {
  const boss = to === "boss";
  return (
    <AppLoginLink
      href={boss ? "/employer" : "/mypage"}
      reason={boss ? "employer" : "my"}
      next={boss ? "/employer" : "/mypage"}
      className="flex w-full items-center gap-4 rounded-card bg-slate-800 p-5 text-left [html[data-ah-big]_&]:gap-3"
    >
      <AppArt name={boss ? "briefcase" : "resume"} className="size-12 shrink-0 [html[data-ah-big]_&]:size-9" />
      <span className="min-w-0 flex-1">
        <span className="block text-body-2 font-medium break-keep text-slate-300">{boss ? "직원을 구하시나요?" : "일자리를 찾으시나요?"}</span>
        <span className="mt-0.5 block text-title-3 font-semibold break-keep text-white">{boss ? "사장님 모드로 바꾸기" : "구직자 모드로 바꾸기"}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
    </AppLoginLink>
  );
}
