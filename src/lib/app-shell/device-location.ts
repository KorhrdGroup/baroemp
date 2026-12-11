/*
  휴대폰 지금 위치 한 번 읽기 — 앱이면 네이티브 위치 플러그인(@capacitor/geolocation), 아니면 브라우저 navigator.geolocation.

  왜: 앱 화면(WKWebView)에서 navigator.geolocation 을 쓰면 iOS 가 허용 창을 두 번 띄운다
  (앱 "바로취업이 위치를 사용하도록 허용" + 웹 "www.job24.co.kr 이(가) 현재 위치를 사용하려고 함").
  애플 심사에서 이상하게 보일 수 있어(12-11) 앱에서는 네이티브로 읽는다 — 허용 창은 앱 것 하나만 뜬다.
  플러그인이 없는 옛 앱 빌드 · 웹은 예전처럼 브라우저 방식.
*/

export type DeviceLocation =
  | { ok: true; lat: number; lng: number }
  /** denied = 휴대폰에서 허용 안 함 · failed = 못 찾음(시간 넘김 · 위치 서비스 꺼짐 등) · unsupported = 이 기기에서 위치를 쓸 수 없음 */
  | { ok: false; reason: "denied" | "failed" | "unsupported" };

export interface DeviceLocationOptions {
  enableHighAccuracy?: boolean;
  timeout: number;
  maximumAge: number;
}

type PermissionState =
  "granted" | "denied" | "prompt" | "prompt-with-rationale";
/** location = 정확한 위치(안드로이드는 정확 · 대략 둘 다 허용돼야 granted), coarseLocation = 대략적인 위치(아이폰은 location 과 같은 값) */
interface NativePermissionStatus {
  location: PermissionState;
  coarseLocation?: PermissionState;
}
interface NativeGeolocation {
  checkPermissions(): Promise<NativePermissionStatus>;
  requestPermissions(opts?: {
    permissions: string[];
  }): Promise<NativePermissionStatus>;
  getCurrentPosition(
    opts: DeviceLocationOptions,
  ): Promise<{ coords: { latitude: number; longitude: number } }>;
}

function nativeGeolocation(): NativeGeolocation | undefined {
  if (typeof window === "undefined") return undefined;
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: Record<string, unknown>;
      };
    }
  ).Capacitor;
  if (!cap?.isNativePlatform?.()) return undefined;
  return cap.Plugins?.Geolocation as NativeGeolocation | undefined;
}

/** 이 기기에서 위치를 읽을 수 있는지(앱 네이티브 플러그인 또는 브라우저 위치 기능) */
export function canReadDeviceLocation(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(nativeGeolocation()) || "geolocation" in navigator;
}

/**
 * 네이티브 권한 상태를 하나로. 우리는 정확도 낮게(enableHighAccuracy:false) 읽으므로 대략적인 위치만 허용돼도 된다 —
 * 안드로이드 12+ 에서 "대략적인 위치"를 고르면 location 은 granted 가 아니고 coarseLocation 만 granted 다(12-11 Opus 리뷰).
 */
function nativeState(
  s: NativePermissionStatus,
): "granted" | "denied" | "prompt" {
  if (s.location === "granted" || s.coarseLocation === "granted")
    return "granted";
  if (
    s.location === "denied" &&
    (s.coarseLocation === undefined || s.coarseLocation === "denied")
  )
    return "denied";
  return "prompt";
}

async function readNativeOnce(
  geo: NativeGeolocation,
  opts: DeviceLocationOptions,
): Promise<DeviceLocation> {
  try {
    let state = nativeState(await geo.checkPermissions());
    if (state === "denied") return { ok: false, reason: "denied" };
    if (state !== "granted") {
      state = nativeState(
        await geo.requestPermissions({
          permissions: ["location", "coarseLocation"],
        }),
      );
      if (state !== "granted") return { ok: false, reason: "denied" };
    }
    const pos = await geo.getCurrentPosition(opts);
    return { ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    // 위치 서비스가 꺼졌거나 시간 넘김 — 다시 눌러 보게
    return { ok: false, reason: "failed" };
  }
}

/** 허용 창을 띄운 채 답이 안 오는 경우까지 막는다: 위치 시간 제한 + 30초(허용 창을 읽고 누를 시간)가 지나면 failed */
function readNative(
  geo: NativeGeolocation,
  opts: DeviceLocationOptions,
): Promise<DeviceLocation> {
  return new Promise((resolve) => {
    const timer = setTimeout(
      () => resolve({ ok: false, reason: "failed" }),
      opts.timeout + 30_000,
    );
    void readNativeOnce(geo, opts).then((r) => {
      clearTimeout(timer);
      resolve(r);
    });
  });
}

function readBrowser(opts: DeviceLocationOptions): Promise<DeviceLocation> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      resolve({ ok: false, reason: "unsupported" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }),
      (e) =>
        resolve({
          ok: false,
          reason: e.code === e.PERMISSION_DENIED ? "denied" : "failed",
        }),
      opts,
    );
  });
}

/** 지금 위치를 한 번 읽는다. 처음이면 휴대폰이 허용 창을 띄운다(앱은 앱 것 하나만) */
export function readDeviceLocation(
  opts: DeviceLocationOptions,
): Promise<DeviceLocation> {
  const geo = nativeGeolocation();
  return geo ? readNative(geo, opts) : readBrowser(opts);
}

/**
 * 위치 허용 상태를 묻기만 한다(허용 창은 띄우지 않음). 앱은 네이티브 권한, 웹은 permissions API.
 * unknown = 알 수 없음(권한 조회가 없는 웹뷰 · 오류) — 눌러 보면 휴대폰이 알려 준 결과로 바뀐다.
 */
export async function deviceLocationPermission(): Promise<
  "granted" | "denied" | "prompt" | "unknown"
> {
  try {
    const geo = nativeGeolocation();
    if (geo) return nativeState(await geo.checkPermissions());
    const s = await navigator.permissions?.query({
      name: "geolocation" as PermissionName,
    });
    if (!s) return "unknown";
    return s.state === "granted"
      ? "granted"
      : s.state === "denied"
        ? "denied"
        : "prompt";
  } catch {
    return "unknown";
  }
}
