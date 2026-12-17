"use client";

import { trackPushOpened } from "@/features/activity/ui-event-tracker";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  attachPushListeners,
  getPushPermission,
  isPushAvailable,
  requestPushPermission,
  syncPushToken,
} from "./app-push";

/*
  앱(TestFlight · 스토어 앱)에서만 보이는 시작 화면 + 첫 실행 온보딩.
  웹 브라우저에서는 아무것도 보이지 않는다. 앱은 User-Agent 끝에 BaroJobApp 을 붙여 온다(apps/mobile/capacitor.config.ts).

  스플래시(남색, 약 1.5초): 로고 · 슬로건 그림 위로 물결이 나타나 흐르다 옅어짐.
    네이티브 정지 화면(같은 그림)에서 그대로 이어지도록 맞췄다.
    앱을 켤 때마다 한 번(sessionStorage). 같은 실행 안에서 화면을 옮겨 다녀도 다시 나오지 않는다.
    서버가 그린 마크업을 <body> 맨 앞에서 도는 짧은 스크립트(APP_LAUNCH_SCRIPT)가 켜서, React 가 깨어나기 전 첫 화면부터 보인다.
  온보딩(처음 설치했을 때 한 번만, localStorage): 세 장. 그림의 움직임은 끝없이 되풀이한다.

  원래 시안: 동료 시안 페이지 /zz-splash (2026-11-30).
*/

/** 네이티브 정지 화면과 같은 그림. 고칠 때는 apps/mobile/resources/splash.png 와 함께 바꾸고 `npm run assets` 를 다시 돌린다. */
const SPLASH_STILL_SRC = "/app/splash.png";
/** 스플래시 바탕. 네이티브 정지 화면도 같은 색(apps/mobile/capacitor.config.ts). */
export const SPLASH_BG = "#000A24";
/*
  앱 첫 실행은 웹뷰가 뜨고 HTML 을 받는 데만 2초 남짓 걸려, 그동안 네이티브 정지 화면(마크만)이 이미 떠 있다.
  그 기다림이 "마크 혼자"로 보이지 않게 네이티브 화면부터 로고 · 슬로건을 다 보여 주고(시안의 마지막 장면),
  웹 스플래시는 같은 그림 위에 물결만 흘려 보낸 뒤 옅어진다. 전체 1.5초. globals.css 의 splash-* 와 맞춰야 한다.
*/
const SPLASH_MS = 1500;
/** 그림 한 바퀴. 가장 늦게 끝나는 조각(약 1.8초) 뒤에 잠깐 쉬었다가 처음부터 다시. */
const ART_LOOP_MS = 2600;

const SPLASH_KEY = "baro_app_splash_shown";
const ONBOARD_KEY = "baro_app_onboarded";

/**
 * 첫 그림 전에 도는 스크립트(<body> 맨 앞). 앱 안일 때만 <html> 에 표시를 붙인다. 웹 브라우저에서는 아무 일도 하지 않는다.
 *  - in-app: 앱 안
 *  - app-launch: 이번 실행에서 처음 → 스플래시를 보인다(sessionStorage)
 *  - app-onboard: 처음 설치 → 온보딩이 뜰 때까지 흰 덮개로 홈을 가린다(localStorage). 저장소를 못 쓰면 온보딩은 건너뛴다.
 * 스플래시 동안은 상태바 글자를 밝게(남색 바탕용). 4초 뒤에는 JS 가 못 깨어났어도 어둡게 되돌린다(흰 페이지 대비). 스플래시가 시작된 시각을 남겨 온보딩이 남은 시간만 기다리게 한다.
 */
export const APP_LAUNCH_SCRIPT = `(function(){try{
if(!/BaroJobApp/.test(navigator.userAgent))return;
var d=document.documentElement;d.classList.add('in-app');
var shown=null,onboarded='1';
try{shown=sessionStorage.getItem('${SPLASH_KEY}');}catch(e){}
try{onboarded=localStorage.getItem('${ONBOARD_KEY}');}catch(e){onboarded='1';}
if(!shown){d.classList.add('app-launch');window.__baroSplashAt=performance.now();}
if(!onboarded)d.classList.add('app-onboard');
var p=window.Capacitor&&window.Capacitor.Plugins;
if(!shown&&p&&p.SystemBars){p.SystemBars.setStyle({style:'DARK'}).catch(function(){});setTimeout(function(){try{p.SystemBars.setStyle({style:'LIGHT'}).catch(function(){});}catch(e){}},4000);}
}catch(e){}})();`;

/**
 * 스플래시 마크업 바로 뒤에서 도는 스크립트. 웹 스플래시가 그려진 다음 프레임에 네이티브 정지 화면을 걷는다(같은 모습이라 이어져 보인다).
 * 스플래시보다 먼저 걷으면 그 사이 페이지가 한 번 비친다. 같은 그림(splash-still)이 다 받아진 뒤에 걷어 로고가 깜빡이지 않게 한다(최대 1.5초).
 */
export const APP_HIDE_NATIVE_SPLASH_SCRIPT = `(function(){try{
if(!/BaroJobApp/.test(navigator.userAgent))return;
var done=false;var hide=function(){if(done)return;done=true;try{var p=window.Capacitor&&window.Capacitor.Plugins;if(p&&p.SplashScreen){p.SplashScreen.hide({fadeOutDuration:0}).catch(function(){});}}catch(e){}};
var later=function(){requestAnimationFrame(function(){requestAnimationFrame(hide);});};
var img=document.querySelector('.app-launch-splash .splash-still');
if(!img||img.complete){later();}else{img.addEventListener('load',later);img.addEventListener('error',later);setTimeout(later,1500);}
}catch(e){}})();`;

function setStatusBarStyle(style: "LIGHT" | "DARK") {
  try {
    const plugins = (window as unknown as { Capacitor?: { Plugins?: Record<string, { setStyle?: (o: { style: string }) => Promise<void> }> } })
      .Capacitor?.Plugins;
    plugins?.SystemBars?.setStyle?.({ style })?.catch(() => {});
  } catch {
    /* 앱이 아니거나 플러그인이 없으면 그만 */
  }
}

const BASE_SLIDES = [
  {
    icon: "jobs",
    title: ["흩어진 일자리를", "한곳에서 찾아요"],
    body: "전국 채용 공고를 모아, 내 지역과 조건에 맞는 일자리만 보여드려요.",
  },
  {
    icon: "assessment",
    title: ["어떤 일이 맞을지", "진단으로 알려드려요"],
    body: "몇 가지 질문에 답하면 내 경력과 성향에 맞는 직업을 추천해 드려요.",
  },
  {
    icon: "support",
    title: ["받을 수 있는 지원금도", "놓치지 마세요"],
    body: "정부24에 공개된 지원제도 가운데 나이 · 지역 · 상황에 맞는 것을 찾아 드려요. 바로취업은 정부 기관이 아니에요.",
  },
];

/** 알림 허용을 권하는 마지막 장. 앱이고 아직 허용 전일 때만 붙는다(아이폰은 묻는 기회가 사실상 한 번이라 설명 뒤에 묻는다). */
const PUSH_SLIDE = {
  icon: "push",
  title: ["새 공고 · 마감 소식을", "알림으로 받아 보세요"],
  body: "맞춤 공고와 지원 마감, 놓치기 쉬운 지원금 소식을 알려 드려요.",
};

const DEEP = "var(--icon-deep, var(--atomic-blue-600))";
const MID = "var(--icon-mid)";
const SOFT = "var(--icon-soft)";
const ACCENT = "var(--icon-accent)";
const after = (ms: number) => ({ animationDelay: `calc(var(--li-delay, 0ms) + ${ms}ms)` });

/* 메인 서비스 그림과 같은 그림을 조각내 움직인다(li-* 는 globals.css). */
const ART: Record<string, React.ReactNode> = {
  // 가방이 톡 떨어져 튕기고 → 손잡이가 들썩 → 잠금쇠가 반짝.
  jobs: (
    <g className="li-anim li-drop">
      <path d="M17 22V11a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v11" stroke={DEEP} strokeWidth="3.5" className="li-anim li-pop" style={after(550)} />
      <rect x="5" y="14" width="38" height="27" rx="5" fill={MID} />
      <path d="M5 19a5 5 0 0 1 5-5h28a5 5 0 0 1 5 5v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-5z" fill={DEEP} />
      <rect x="20" y="24" width="8" height="8" rx="2" fill={ACCENT} className="li-anim li-twinkle" style={after(800)} />
    </g>
  ),
  // 검사지의 줄이 그어지고 → 돋보기가 흔들리며 살피고 → 확인 표시가 그려진다.
  assessment: (
    <>
      <rect x="7" y="8" width="26" height="34" rx="4" fill={SOFT} />
      <rect x="14" y="4" width="12" height="8" rx="3" fill={DEEP} />
      <path d="M13.5 19.5h13" pathLength={1} stroke={MID} strokeWidth="3" strokeLinecap="round" className="li-anim li-draw" />
      <path d="M13.5 25.5h8" pathLength={1} stroke={MID} strokeWidth="3" strokeLinecap="round" className="li-anim li-draw" style={after(250)} />
      <g className="li-anim li-swing" style={after(500)}>
        <circle cx="31" cy="31" r="8" fill="white" stroke={DEEP} strokeWidth="3.5" />
        <path d="M37 37l5.5 5.5" stroke={DEEP} strokeWidth="4.5" strokeLinecap="round" />
      </g>
      <path d="M27.5 31l2.5 2.5 4.5-5" pathLength={1} stroke={ACCENT} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="li-anim li-draw" style={after(1300)} />
    </>
  ),
  // 종이 흔들리고 → 빨간 점이 반짝.
  push: (
    <>
      <g className="li-anim li-swing">
        <path d="M24 6a12 12 0 0 0-12 12v8.5L8.5 32a1.5 1.5 0 0 0 1.3 2.3h28.4a1.5 1.5 0 0 0 1.3-2.3L36 26.5V18A12 12 0 0 0 24 6z" fill={MID} />
        <path d="M19 36.5a5 5 0 0 0 10 0" stroke={DEEP} strokeWidth="3.5" strokeLinecap="round" />
      </g>
      <circle cx="35" cy="11" r="5.5" fill="#FF5A4F" stroke="white" strokeWidth="2" className="li-anim li-twinkle" style={after(600)} />
    </>
  ),
  // 뒤 동전 → 앞 동전이 차례로 떨어져 튕기고 → 원화 표시가 그어진다.
  support: (
    <>
      <g className="li-anim li-drop">
        <circle cx="31" cy="17" r="12" fill={SOFT} />
        <circle cx="31" cy="17" r="7" stroke={MID} strokeWidth="2" />
      </g>
      <g className="li-anim li-drop" style={after(300)}>
        <circle cx="19" cy="30" r="14" fill={DEEP} />
        <circle cx="19" cy="30" r="10" fill={MID} />
        <path d="M13 26l2.5 9 3.5-9 3.5 9 2.5-9" pathLength={1} stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="li-anim li-draw" style={after(900)} />
        <path d="M12 30h14" pathLength={1} stroke="white" strokeWidth="2.2" strokeLinecap="round" className="li-anim li-draw" style={after(1250)} />
      </g>
    </>
  ),
};

const noSubscribe = () => () => {};
const readOnboardFlag = () => document.documentElement.classList.contains("app-onboard");

export function AppLaunch() {
  // 스플래시 마크업은 서버부터 늘 그려 둔다. 보일지는 CSS(html.app-launch)가 정하고, 시간이 다 되면 걷는다.
  const [splash, setSplash] = useState(true);
  // 처음 설치면 첫 스크립트가 html.app-onboard 를 붙여 둔다. 서버에서는 늘 false(서버 HTML 에는 온보딩이 없다).
  const needsOnboarding = useSyncExternalStore(noSubscribe, readOnboardFlag, () => false);
  const [onboardDone, setOnboardDone] = useState(false);
  // 스플래시가 아직 몇 ms 남았는지는 깨어날 때 한 번 잰다. 늦게 깨어나면 그만큼 덜 기다린다.
  const [splashLeft] = useState(() => {
    if (typeof document === "undefined" || !document.documentElement.classList.contains("app-launch")) return 0;
    const startedAt = (window as unknown as { __baroSplashAt?: number }).__baroSplashAt ?? 0;
    return Math.max(0, SPLASH_MS - (performance.now() - startedAt));
  });

  useEffect(() => {
    const html = document.documentElement;
    if (!html.classList.contains("app-launch")) return;
    try {
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      /* 저장이 막혀도 이번 화면은 그대로 보인다 */
    }
    // 스플래시가 옅어지기 시작할 때(끝나기 0.4초 전) 상태바 글자를 다시 어둡게. 아래는 흰 화면이다.
    const bar = setTimeout(() => setStatusBarStyle("LIGHT"), Math.max(0, splashLeft - 400));
    const t = setTimeout(() => {
      html.classList.remove("app-launch");
      setSplash(false);
    }, splashLeft);
    return () => {
      clearTimeout(bar);
      clearTimeout(t);
    };
  }, [splashLeft]);

  // 푸시: 알림을 눌러 앱이 열리면 그 화면으로, 이미 허용된 기기는 켤 때마다 토큰을 보낸다(회원 연결 · 갱신).
  const router = useRouter();
  useEffect(() => {
    if (!isPushAvailable()) return;
    void attachPushListeners((url) => router.push(url), trackPushOpened);
    void syncPushToken();
  }, [router]);
  // 회원 연결은 로그인 · 로그아웃 처리(서버)가 쿠키로 바로 바꾼다(src/lib/push/link.ts). 여기서는 켤 때 한 번만 보낸다.

  const finishOnboarding = useCallback(() => {
    try {
      localStorage.setItem(ONBOARD_KEY, "1");
    } catch {
      /* 다음 실행에 한 번 더 보여도 괜찮다 */
    }
    document.documentElement.classList.remove("app-onboard");
    setOnboardDone(true);
  }, []);

  return (
    <>
      {/* 첫 설치 때 온보딩이 깨어나기 전까지 홈이 비치지 않게 가리는 흰 덮개(html.app-onboard 일 때만 보인다). */}
      <div aria-hidden className="app-onboard-cover" />
      {needsOnboarding && !onboardDone && (
        <Onboarding startDelay={Math.max(0, splashLeft - 200)} onDone={finishOnboarding} />
      )}
      {splash && (
        <div aria-hidden className="app-launch-splash" style={{ backgroundColor: SPLASH_BG }}>
          {/* 네이티브 정지 화면과 똑같은 그림(public/app/splash.png = apps/mobile/resources/splash.png).
              둘 다 화면 높이에 맞춰 가운데를 채우므로(aspect fill), 어떤 휴대폰에서도 넘어가는 순간 로고 자리가 그대로다.
              웹에서는 숨겨진 칸이라 lazy 로 두어 내려받지 않는다. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={SPLASH_STILL_SRC} alt="" loading="lazy" className="splash-still pointer-events-none absolute inset-0 h-full w-full object-cover object-center" />
          {/* 메인 첫 화면과 같은 바탕 그림(흐린 비단 띠). 나타난 뒤에는 끝없이 천천히 흐른다. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/draft3/hero-taeguk-silky.jpg"
            alt=""
            loading="lazy"
            className="splash-wave pointer-events-none absolute inset-x-0 bottom-[6%] h-[46%] w-full object-cover object-center mix-blend-screen blur-[3px] [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)]"
          />
        </div>
      )}
    </>
  );
}

/** 온보딩 세 장(+ 앱에서 알림을 아직 허용하지 않았으면 "알림 받기" 한 장). 끝내거나 건너뛰면 사라지고 아래의 실제 화면이 드러난다. */
function Onboarding({ startDelay, onDone }: { startDelay: number; onDone: () => void }) {
  // 앱 안이고 푸시를 아직 허용하지 않았으면 마지막에 "알림 받기" 장을 붙인다. 온보딩은 깨어난 뒤에만 그려져 서버와 어긋나지 않는다.
  const [slides, setSlides] = useState(() => (isPushAvailable() ? [...BASE_SLIDES, PUSH_SLIDE] : BASE_SLIDES));
  useEffect(() => {
    if (!isPushAvailable()) return;
    let alive = true;
    // 아직 묻지 않은 기기에만 묻는다. 이미 허용했거나 거절했으면(허용 창이 다시 안 뜬다) 이 장을 뺀다.
    void getPushPermission().then((p) => {
      if (alive && p !== "prompt" && p !== "prompt-with-rationale") setSlides(BASE_SLIDES);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [index, setIndex] = useState(0);
  const [closing, setClosing] = useState(false);
  // 그림을 통째로 다시 그려 움직임을 처음부터 되풀이한다(조각들의 차례 · 쉼까지 그대로).
  const [loop, setLoop] = useState(0);

  // 닫을 때 옅어지는 0.3초를 기다렸다가 부모에게 알린다(부모가 이 화면을 걷어 반복 타이머도 함께 멈춘다).
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(onDone, 300);
    return () => clearTimeout(t);
  }, [closing, onDone]);

  // 흰 덮개를 먼저 걷어야 온보딩이 옅어지는 동안 아래의 홈이 함께 드러난다(덮개가 남아 있으면 0.3초 뒤 홈이 툭 튀어나온다).
  const close = () => {
    document.documentElement.classList.remove("app-onboard");
    setClosing(true);
  };

  // 이전 장으로 갈 때는 그림이 왼쪽에서 들어오게(방향이 손짓과 맞게).
  const [back, setBack] = useState(false);
  const goTo = (next: number) => {
    if (next < 0 || next >= slides.length || next === index) return;
    setBack(next < index);
    setIndex(next);
    setLoop(0);
  };

  /*
    좌우로 밀어 넘기기. 왼쪽으로 밀면 다음 장, 오른쪽으로 밀면 이전 장. 마지막 장에서는 밀어도 닫히지 않는다
    ("시작하기"를 눌러야 끝난다 — 실수로 밀다 놓치지 않게). 세로로 더 많이 움직였으면 넘기지 않는다.
  */
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || closing) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
    goTo(dx < 0 ? index + 1 : index - 1);
  };

  // 첫 장은 스플래시가 걷힌 뒤에 움직이기 시작하고, 그 뒤로는 ART_LOOP_MS 마다 되풀이한다.
  const firstDelay = index === 0 && loop === 0 ? startDelay : 0;
  useEffect(() => {
    if (closing) return;
    let interval: ReturnType<typeof setInterval> | undefined;
    const first = setTimeout(() => {
      setLoop((n) => n + 1);
      interval = setInterval(() => setLoop((n) => n + 1), ART_LOOP_MS);
    }, ART_LOOP_MS + (index === 0 ? startDelay : 0));
    return () => {
      clearTimeout(first);
      if (interval) clearInterval(interval);
    };
  }, [index, startDelay, closing]);

  const slide = slides[index] ?? slides[slides.length - 1];
  const last = index >= slides.length - 1;
  const isPushSlide = slide.icon === "push";
  const slideDelay = index === 0 ? startDelay : 0;

  return (
    <div
      className="draft3-theme fixed inset-0 z-[200] flex touch-none flex-col bg-white px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] transition-opacity duration-300"
      style={{ opacity: closing ? 0 : 1 }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div className="flex h-11 items-center justify-end">
        {!last && (
          <button type="button" onClick={close} className="h-11 px-2 text-body-3 font-medium text-slate-600">
            건너뛰기
          </button>
        )}
      </div>

      <div key={index} className={`onboard-slide ${back ? "onboard-back" : ""} flex flex-1 flex-col items-center justify-center text-center`} style={{ animationDelay: `${slideDelay}ms` }}>
        <span
          key={loop}
          data-play="on"
          className="flex size-44 items-center justify-center rounded-full bg-baro-blue-50"
          style={{ "--li-delay": `${firstDelay + 250}ms` } as React.CSSProperties}
        >
          <svg viewBox="0 0 48 48" fill="none" aria-hidden className="size-24 overflow-visible">
            {ART[slide.icon]}
          </svg>
        </span>
        <h2 className="mt-10 text-[1.625rem] leading-[1.4] font-extrabold tracking-[-0.02em] break-keep text-slate-900">
          {slide.title[0]}
          <br />
          <span className="text-baro-blue">{slide.title[1]}</span>
        </h2>
        <p className="mt-4 max-w-[17rem] text-body-1 leading-[1.6] font-medium break-keep text-slate-600">{slide.body}</p>
      </div>

      <div className="flex justify-center gap-2" aria-label={`${slides.length}장 중 ${index + 1}번째`}>
        {slides.map((s, i) => (
          <span key={s.icon} className={`h-2 rounded-full transition-all duration-300 ${i === index ? "w-6 bg-slate-500" : "w-2 bg-slate-200"}`} />
        ))}
      </div>

      <button
        type="button"
        onClick={() => {
          if (isPushSlide) {
            // 허용하든 거절하든 온보딩은 끝낸다. 나중에 마이 > 알림(휴대폰 알림)이나 앱 홈 위 안내 줄에서 다시 켤 수 있다.
            void requestPushPermission().finally(close);
          } else if (last) close();
          else goTo(index + 1);
        }}
        className="mt-8 flex h-14 w-full items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
      >
        {isPushSlide ? "알림 받기" : last ? "시작하기" : "다음"}
        {!isPushSlide && <ArrowRight aria-hidden className="size-5" />}
      </button>
      {isPushSlide && (
        <button type="button" onClick={close} className="mt-2 h-12 w-full text-body-2 font-medium text-slate-500">
          나중에 할게요
        </button>
      )}
    </div>
  );
}
