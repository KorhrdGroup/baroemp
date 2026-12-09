/*
  앱 큰 글씨 모드(확정안 draft/app-home my.tsx TextScaleHost · layout.tsx, 12/7~8). 앱에서만 쓴다 — 웹 머리글의 "가 가"(screen-scale-control)와는 따로다.
  - 화면 전체를 zoom 1.2 로 키운다(글자 토큰이 px 라 글자만 키울 수 없다). 12/8 "글자만 120%"와 비교해 전체 120% 로 정했다
  - 고른 값은 이 기기에만 둔다(localStorage). 서버에는 저장하지 않는다
  - 켜져 있으면 <html> 에 data-ah-big 을 달아 globals.css 의 큰 글씨 규칙(.ah-app 아래 keep-all · pretty · .ah-tight 여백)을 켠다
  - 첫 그림에서 깜빡이지 않게 (site)/layout 이 앱일 때만 APP_TEXT_SCALE_SCRIPT 를 본문 맨 앞에 넣는다. 화면을 옮겨 다닐 때는 AppTextScaleHost(app-ui/app-text-scale.tsx)가 맡는다
  여기는 브라우저 · 서버 어디서나 읽는 값과 순수 함수만 둔다(서버 레이아웃이 스크립트 글을 가져다 쓴다).
*/

export const APP_TEXT_SCALE_KEY = "ah-text-scale";
/** 고를 수 있는 값: 보통 · 크게(120%). 확정안과 같은 두 단계 */
export const APP_TEXT_SCALE_NORMAL = "1";
export const APP_TEXT_SCALE_BIG = "1.2";
/** 큰 글씨일 때 <html> 에 다는 속성(이름만, 값 없음) */
export const APP_TEXT_SCALE_ATTR = "data-ah-big";

/**
 * 큰 글씨여도 확대하지 않는 앱 화면: 일자리 지도(/jobs/map).
 * 카카오맵은 끌기 · 손가락 벌리기 · 누른 자리를 화면 좌표로 계산해서, 페이지에 zoom 을 걸면 지도가 손가락보다 1.2배 더 움직이거나 누른 자리가 어긋난다.
 * 공고 상세의 작은 지도는 움직이지 않는 지도(draggable: false)라 그대로 키운다.
 */
const SCALE_SKIP = /^\/jobs\/map\/?$/;
/** 낱말 묶음(nbsp)을 하지 않는 화면: 이력서 · 자기소개서(이번 큰 글씨 범위 밖, 편집기 글을 건드리지 않게) */
const BIND_SKIP = /^\/(?:resume|cover-letter)(?:\/|$)/;

/** 저장된 값(saved)과 지금 주소로 이 화면을 키울지 */
export function appTextScaleOn(saved: string | null | undefined, pathname: string): boolean {
  return saved === APP_TEXT_SCALE_BIG && !SCALE_SKIP.test(pathname);
}

/** 큰 글씨 화면에서 낱말 묶음을 할지 */
export function appTextBindOn(saved: string | null | undefined, pathname: string): boolean {
  return appTextScaleOn(saved, pathname) && !BIND_SKIP.test(pathname);
}

/**
 * 첫 그림 전에 도는 짧은 스크립트(웹 브라우저에는 넣지 않는다). 저장된 값이 "크게"이고 지도 화면이 아니면 <html> 에 zoom · 속성을 단다.
 * localStorage 를 못 읽는 웹뷰(막힘)에서는 조용히 보통 크기로 둔다.
 */
export const APP_TEXT_SCALE_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(APP_TEXT_SCALE_KEY)})===${JSON.stringify(APP_TEXT_SCALE_BIG)}&&!${SCALE_SKIP.toString()}.test(location.pathname)){var d=document.documentElement;d.style.zoom=${JSON.stringify(APP_TEXT_SCALE_BIG)};d.setAttribute(${JSON.stringify(APP_TEXT_SCALE_ATTR)},"")}}catch(e){}`;

/*
  큰 글씨 줄바꿈 묶음(확정안 my.tsx BINDS, 12/8). 줄이 좁아지면 "고칠 / 수 있어요" · "약 / 3~5분" · "발급비 / · 학점은행제"처럼
  뜻 묶음이 갈라져, 큰 글씨일 때만 화면 글의 그 사이 띄어쓰기를 줄 안 바뀌는 띄어쓰기(U+00A0)로 바꾼다.
*/
const NBSP = " ";
const BINDS: [RegExp, string][] = [
  [/(\S) 수 (있|없)/g, `$1${NBSP}수${NBSP}$2`], // 고칠 수 있어요 · 알 수 없어요
  [/약 (\d)/g, `약${NBSP}$1`], // 약 3~5분 · 약 2km
  [/ · /g, `${NBSP}· `], // 가운뎃점은 앞 낱말에 붙여 줄 머리에 오지 않게
  [/([가-힣]) (때|것)(?=[\s.,?!]|$)/g, `$1${NBSP}$2`], // 쓸 때 · 할 것
  [/([가-힣]) (\d[\d,]*P)/g, `$1${NBSP}$2`], // 교육포인트 300P
  [/(공고만?) 보기/g, `$1${NBSP}보기`], // 요양보호사 / 공고만 보기
];

/** 글 한 토막의 묶음 띄어쓰기를 바꾼다. 바꾼 글은 다시 걸리지 않는다(띄어쓰기가 없어져서) */
export function bindTextPhrases(text: string): string {
  return BINDS.reduce((t, [re, to]) => t.replace(re, to), text);
}
