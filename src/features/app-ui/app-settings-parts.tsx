"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Info, LocateFixed } from "lucide-react";
import { cn } from "@/lib/utils";
import { ensureLocationConsent } from "@/features/location-consent/location-consent-ask";
import { AppLocationConsentRow } from "@/features/location-consent/location-consent-setting";

/*
  앱 설정(app-settings.tsx)에서 기기에 물어야 하는 줄: 위치 정보 사용(기기 위치 권한) · 앱 버전(@capacitor/app).
  확정안 Settings 의 "위치 정보 사용" 스위치는 시안 값(sessionStorage)이었다. 운영에는 따로 저장하는 설정이 없어,
  같은 모양으로 기기 위치 권한(일자리 지도의 "내 위치"가 쓰는 것)을 보여 주고, 묻기 전이면 누를 때 휴대폰이 묻게 하고,
  이미 정한 뒤면 휴대폰 설정에서 바꾸라고 알려 준다(앱 마이 "휴대폰 알림" 줄과 같은 방식).
  12/10 위치정보법: 같은 칸에 "위치기반서비스 이용 동의" 줄(켜기 = 동의 창, 끄기 = 철회)을 둔다. 휴대폰 허용을 묻는 것도 그 동의가 먼저다.
*/

const noop = () => () => {};

type Geo = "unknown" | "granted" | "denied" | "prompt" | "busy";

/** 위치 권한 읽기. 권한 조회(permissions API)가 없는 웹뷰는 "unknown" — 눌러 보면 휴대폰이 알려 준 결과로 바뀐다 */
async function readGeo(): Promise<Geo> {
  try {
    const s = await navigator.permissions?.query({ name: "geolocation" as PermissionName });
    if (!s) return "unknown";
    return s.state === "granted" ? "granted" : s.state === "denied" ? "denied" : "prompt";
  } catch {
    return "unknown";
  }
}

const SETTINGS_PATH = "휴대폰 설정 > 한평생 바로취업 > 위치";

/** "위치" 칸 전체. 이 기기에서 위치를 쓸 수 없으면 칸째 그리지 않는다 */
export function LocationSection({ headClass, consentOn }: { headClass: string; /** 서버가 읽은 위치기반서비스 동의(첫 그림용) */ consentOn: boolean }) {
  const supported = useSyncExternalStore(noop, () => "geolocation" in navigator, () => true);
  const [geo, setGeo] = useState<Geo>("unknown");
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const read = () => {
      void readGeo().then((g) => {
        if (alive && g !== "unknown") setGeo(g);
      });
    };
    read();
    // 휴대폰 설정에서 바꾸고 돌아온 경우(안드로이드 웹뷰는 visibilitychange 가 안 올 때가 있어 Capacitor 의 resume 도 듣는다)
    const onBack = () => {
      if (document.visibilityState === "visible") read();
    };
    document.addEventListener("visibilitychange", onBack);
    document.addEventListener("resume", onBack);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onBack);
      document.removeEventListener("resume", onBack);
    };
  }, []);

  if (!supported) return null;

  const onClick = () => {
    if (geo === "busy") return;
    if (geo === "granted") {
      setHint(`${SETTINGS_PATH}에서 끌 수 있어요.`);
      return;
    }
    if (geo === "denied") {
      setHint(`${SETTINGS_PATH}에서 켤 수 있어요.`);
      return;
    }
    // 묻기 전(또는 모름): 위치기반서비스 동의를 먼저 받고(없으면 동의 창), 휴대폰이 허용 창을 띄운다. 위치 값은 쓰지 않고 허용 여부만 본다
    setHint(null);
    setGeo("busy");
    void ensureLocationConsent().then((agreed) => {
      if (!agreed) {
        setGeo("prompt");
        return;
      }
      askDevice();
    });
  };

  const askDevice = () => {
    navigator.geolocation.getCurrentPosition(
      () => setGeo("granted"),
      (e) => {
        if (e.code === e.PERMISSION_DENIED) {
          setGeo("denied");
          setHint(`${SETTINGS_PATH}에서 켤 수 있어요.`);
        } else {
          setGeo("prompt");
          setHint("지금은 위치를 찾지 못했어요. 잠시 뒤 다시 눌러 주세요.");
        }
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };

  const on = geo === "granted";
  return (
    <section className="rounded-card bg-white">
      <h2 className={headClass}>위치</h2>
      <ul className="divide-y divide-slate-100 pb-1">
        <li>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            disabled={geo === "busy"}
            onClick={onClick}
            className="@container flex w-full items-center gap-4 px-5 py-4 text-left"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700 @max-[19em]:hidden">
              <LocateFixed className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold text-slate-900">위치 정보 사용</span>
              <span className="mt-0.5 block text-body-2 break-keep text-slate-600">일자리 지도에서 내 주변 공고를 찾을 때 써요</span>
            </span>
            <span aria-hidden className={cn("relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors", on ? "bg-baro-blue" : "bg-slate-300")}>
              <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform", on ? "translate-x-5.5" : "translate-x-0.5")} />
            </span>
          </button>
          {hint && (
            <p role="status" className="-mt-1 px-5 pb-3 text-body-3 break-keep text-slate-600">
              {hint}
            </p>
          )}
        </li>
        <AppLocationConsentRow initialOn={consentOn} />
      </ul>
    </section>
  );
}

interface AppInfoPlugin {
  getInfo: () => Promise<{ version?: string; build?: string }>;
}

/** 앱 버전 줄. 앱(Capacitor) 껍데기가 주는 실제 버전(@capacitor/app App.getInfo). 웹뷰가 아니면(버전을 모르면) 줄째 숨긴다 */
export function AppVersionRow() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    const app = (window as unknown as { Capacitor?: { Plugins?: { App?: AppInfoPlugin } } }).Capacitor?.Plugins?.App;
    if (!app?.getInfo) return;
    let alive = true;
    app
      .getInfo()
      .then((info) => {
        if (alive && info.version) setVersion(info.version);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!version) return null;
  return (
    <li className="flex min-h-16 items-center gap-4 px-5 py-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-700">
        <Info className="size-5" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
        <span className="text-body-1 font-semibold whitespace-nowrap text-slate-900">앱 버전</span>
        <span className="text-body-2 whitespace-nowrap text-slate-600">{version}</span>
      </span>
    </li>
  );
}
