import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { CharStyleFromUrl } from "./char-style";
import { LoginSheetHost } from "./guest";
import { TextScaleHost } from "./my";
import { OutsideNoticeHost } from "./outside";
import { PointToastHost } from "./toast";

/*
  임시 시안: 앱 홈 · 공고 목록 세 방향(기획안 15쪽: A 지금 바로취업 고도화 · B 고워크 형식 · C 당근 형식). 고르기 위한 화면이라 커밋하지 않는다.
  /zz-home = 세 안 나란히 보기, /zz-home/a · b · c = 휴대폰에서 눌러보는 화면.
*/
export const metadata: Metadata = { title: "앱 시안", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function ZzHomeLayout({ children }: { children: React.ReactNode }) {
  if (process.env.VERCEL_ENV === "production") notFound();
  return (
    <div className="draft3-theme draft-cool-grey zz-soft min-h-dvh">
      {/* 시안을 가리는 개발 표시(왼쪽 아래 N)를 이 화면에서만 감추고, 휴대폰처럼 스크롤바 자리를 비우지 않는다. */}
      <style>{`nextjs-portal{display:none} html{scrollbar-gutter:auto;scrollbar-width:none} html::-webkit-scrollbar{display:none}`}</style>
      {/*
        글자가 빽빽하고 너무 까맣다는 의견(12/2)에 맞춰 시안 안에서만:
        - 글자색 900~600 을 한 단계씩 눅인 쿨그레이로(#222 → #31363E 등)
        - 줄 간격을 넓힘(본문 18px 기준 1.2배 → 1.55배). 클래스의 leading-* 보다 이 값이 앞선다
      */}
      <style>{`
        .draft-cool-grey.zz-soft{--atomic-mono-900:#31363E;--atomic-mono-800:#444A54;--atomic-mono-700:#565D68;--atomic-mono-600:#686E79}
        .zz-soft .text-title-1{line-height:1.35} .zz-soft .text-title-2{line-height:1.4} .zz-soft .text-title-3{line-height:1.45}
        .zz-toast{animation:zz-toast-in .28s ease-out both} @keyframes zz-toast-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion:reduce){.zz-toast{animation:none}}
        :root:has(.zz-detail){--zz-toast-bottom:10rem}
        .zz-soft .text-body-1{line-height:1.55} .zz-soft .text-body-2{line-height:1.55} .zz-soft .text-body-3{line-height:1.5}
      `}</style>
      {/*
        움직임(12/2). 세 시안 같은 값:
        - 바텀시트 · 화면 전체 판(motion.tsx SheetFrame): 아래에서 올라오고 뒤가 서서히 어두워짐. 닫을 때는 조금 더 빨리 내려감
        - 단추 · 알약 · 칩 · 단추 모양 링크: 누르는 동안 살짝 작아지고, 고른 색으로 부드럽게 바뀜
        - 찜 하트 · 별: 켤 때 한 번 톡 커졌다 돌아옴. 막대(포인트 · 미션 · 다음 할 일): 늘어나는 것이 보임
        - 묶음 · 직종을 바꾸면 목록이 살짝 떠오르며 바뀜(.zz-swap)
        - 움직임 줄이기를 켠 기기에서는 모두 끈다(시트는 닫힘을 알리려고 1ms 만 남긴다)
      */}
      <style>{`
        .zz-backdrop{animation:zz-dim-in .24s ease-out both}
        .zz-backdrop.zz-out{animation:zz-dim-out .22s ease-in both}
        .zz-sheet{animation:zz-sheet-in .34s cubic-bezier(.22,1,.36,1) both}
        .zz-out .zz-sheet{animation:zz-sheet-out .22s cubic-bezier(.4,0,1,1) both}
        @keyframes zz-dim-in{from{background-color:rgb(0 0 0/0)}}
        @keyframes zz-dim-out{to{background-color:rgb(0 0 0/0)}}
        @keyframes zz-sheet-in{from{transform:translateY(100%)}}
        @keyframes zz-sheet-out{to{transform:translateY(100%)}}
        .zz-soft :is(button,a:is(.rounded-full,.rounded-xl,.rounded-2xl,.rounded-card)){-webkit-tap-highlight-color:transparent;transition:scale .16s cubic-bezier(.22,1,.36,1),background-color .2s ease,border-color .2s ease,color .2s ease,box-shadow .2s ease}
        .zz-soft :is(button:not(:disabled),a:is(.rounded-full,.rounded-xl,.rounded-2xl,.rounded-card)):active{scale:.97}
        .zz-pop{animation:zz-pop .34s cubic-bezier(.34,1.56,.64,1)}
        @keyframes zz-pop{0%{scale:1}40%{scale:1.28}100%{scale:1}}
        .zz-bar{transition:width .6s cubic-bezier(.22,1,.36,1)}
        .zz-swap{animation:zz-swap .28s ease-out both}
        .zz-grow{animation:zz-grow .7s cubic-bezier(.34,1.56,.64,1) both}
        .zz-bubble{animation:zz-bubble 1.8s ease-out both}
        @keyframes zz-bubble{0%{opacity:0;scale:.5}15%{opacity:1;scale:1.08}22%{scale:1}82%{opacity:1}100%{opacity:0}}
        @keyframes zz-grow{0%{scale:.7;opacity:.4}55%{scale:1.12;opacity:1}100%{scale:1}}
        @keyframes zz-swap{from{opacity:0;transform:translateY(6px)}}
        .zz-wobble{animation:zz-wobble 2.8s ease-in-out infinite}
        @keyframes zz-wobble{0%,55%,100%{rotate:0deg}9%{rotate:-6deg}19%{rotate:5deg}29%{rotate:-3.5deg}39%{rotate:2deg}47%{rotate:-.8deg}}
        .zz-hop{animation:zz-hop 2.4s cubic-bezier(.33,0,.4,1) infinite}
        @keyframes zz-hop{0%,40%,100%{translate:0 0;scale:1 1}10%{translate:0 0;scale:1.04 .95}22%{translate:0 -9%;scale:.97 1.04}34%{translate:0 0;scale:1.04 .96}}
        .zz-bob{animation:zz-bob 2.2s ease-in-out infinite alternate}
        @keyframes zz-bob{from{translate:0 0;scale:1 1}to{translate:0 -3%;scale:1 1.02}}
        .zz-sway{animation:zz-sway 3s ease-in-out infinite alternate}
        @keyframes zz-sway{from{rotate:-2.5deg}to{rotate:2.5deg}}
        /* 큰 글씨 줄바꿈(12/8): 마지막 줄에 한 낱말만 남지 않게(pretty). 제목을 고르게(balance)는 "받을 수 / 있는 지원금부터"처럼 뜻을 갈라 뺐다. 붙어야 하는 묶음은 my.tsx 가 붙인다. 낱말 중간에서는 끊지 않는다(keep-all). text-wrap 묶음 대신 text-wrap-style 을 써야 whitespace-nowrap · truncate 를 풀지 않는다 */
        html[data-zz-big] .zz-soft{word-break:keep-all}
        html[data-zz-big] .zz-soft :is(p,span,a,button,li,dd,dt,label,div):not(.text-balance){text-wrap-style:pretty}
        /* 큰 글씨 여백(12/8): 화면을 1.2배 키우면 여백도 같이 커져 빈 곳이 늘어난다. .zz-tight 를 붙인 화면은 카드 안 여백 20→16px(24→20px), 카드 사이 16→12px 로 줄여 확대 뒤 보통 크기와 비슷하게 보이게. 글자 · 단추 높이는 그대로(지금은 마이 · 홈 · 일자리). 오리 카드처럼 오른쪽 여백(pr-)을 따로 둔 곳은 그 값을 지킨다 */
        html[data-zz-big] .zz-tight .p-5{padding-block:1rem;padding-left:1rem}
        html[data-zz-big] .zz-tight .p-5:not([class*="pr-"]){padding-right:1rem}
        html[data-zz-big] .zz-tight .p-6{padding:1.25rem}
        html[data-zz-big] .zz-tight .py-6{padding-block:1.25rem}
        html[data-zz-big] .zz-tight .px-5{padding-inline:1rem}
        html[data-zz-big] .zz-tight .pl-5{padding-left:1rem}
        html[data-zz-big] .zz-tight .pt-5{padding-top:1rem}
        html[data-zz-big] .zz-tight .pb-5{padding-bottom:1rem}
        html[data-zz-big] .zz-tight .mx-5{margin-inline:1rem}
        html[data-zz-big] .zz-tight .mb-4{margin-bottom:.75rem}
        html[data-zz-big] .zz-tight .space-y-4>:not(:last-child){margin-block-end:.75rem}
        @media (prefers-reduced-motion:reduce){
          .zz-backdrop,.zz-sheet,.zz-backdrop.zz-out,.zz-out .zz-sheet{animation-duration:1ms!important}
          .zz-pop,.zz-swap,.zz-grow,.zz-bubble,.zz-wobble,.zz-hop,.zz-bob,.zz-sway{animation:none} .zz-bar{transition:none}
          .zz-soft :is(button,a){transition:none} .zz-soft :is(button,a):active{scale:none}
        }
      `}</style>
      {children}
      <PointToastHost />
      <OutsideNoticeHost />
      <CharStyleFromUrl />
      <LoginSheetHost />
      <TextScaleHost />
    </div>
  );
}
