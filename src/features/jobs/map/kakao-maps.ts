/**
 * 카카오맵 JavaScript SDK 불러오기와, 이 화면이 쓰는 만큼의 모양(type).
 * 키는 NEXT_PUBLIC_KAKAO_MAP_JS_KEY(카카오 개발자 콘솔의 JavaScript 키). 브라우저에 보이는 키라
 * 카카오 콘솔의 "JavaScript SDK 도메인"(www.job24.co.kr · job24.co.kr · localhost:3000)에서만 열린다.
 * 앱(아이폰 · 안드로이드)은 www.job24.co.kr 를 그대로 띄우므로 같은 키 · 같은 도메인으로 열린다.
 */

export interface KakaoLatLng {
  getLat(): number;
  getLng(): number;
}

export interface KakaoBounds {
  getSouthWest(): KakaoLatLng;
  getNorthEast(): KakaoLatLng;
}

export interface KakaoMap {
  getBounds(): KakaoBounds;
  getCenter(): KakaoLatLng;
  getLevel(): number;
  setLevel(level: number, options?: { anchor?: KakaoLatLng; animate?: boolean | { duration: number } }): void;
  setCenter(latlng: KakaoLatLng): void;
  panTo(latlng: KakaoLatLng): void;
  relayout(): void;
  setMaxLevel(level: number): void;
}

export interface KakaoCustomOverlay {
  setMap(map: KakaoMap | null): void;
  setPosition(latlng: KakaoLatLng): void;
  setZIndex(z: number): void;
}

export interface KakaoMaps {
  LatLng: new (lat: number, lng: number) => KakaoLatLng;
  Map: new (
    container: HTMLElement,
    // draggable · scrollwheel · disableDoubleClickZoom: 움직이지 않는 작은 지도(앱 공고 상세 근무 위치)에서만 끈다. 빼면 카카오 기본값(켬)
    options: { center: KakaoLatLng; level: number; draggable?: boolean; scrollwheel?: boolean; disableDoubleClickZoom?: boolean },
  ) => KakaoMap;
  CustomOverlay: new (options: {
    position: KakaoLatLng;
    content: HTMLElement;
    xAnchor?: number;
    yAnchor?: number;
    zIndex?: number;
    clickable?: boolean;
  }) => KakaoCustomOverlay;
  event: {
    addListener(target: unknown, type: string, handler: () => void): void;
    removeListener(target: unknown, type: string, handler: () => void): void;
  };
  load(callback: () => void): void;
}

declare global {
  interface Window {
    kakao?: { maps: KakaoMaps };
  }
}

let loading: Promise<KakaoMaps> | null = null;

/** SDK 를 한 번만 불러 kakao.maps 를 돌려준다. 키가 없거나 도메인이 등록 안 됐으면 실패한다. */
export function loadKakaoMaps(): Promise<KakaoMaps> {
  if (loading) return loading;
  const key = process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY;
  loading = new Promise<KakaoMaps>((resolve, reject) => {
    if (!key) {
      reject(new Error("카카오맵 키(NEXT_PUBLIC_KAKAO_MAP_JS_KEY)가 없습니다."));
      return;
    }
    if (window.kakao?.maps?.Map) {
      resolve(window.kakao.maps);
      return;
    }
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false`;
    script.async = true;
    script.onload = () => {
      const maps = window.kakao?.maps;
      if (!maps) {
        reject(new Error("카카오맵을 불러오지 못했습니다(도메인 등록 확인)."));
        return;
      }
      maps.load(() => resolve(maps));
    };
    script.onerror = () => reject(new Error("카카오맵을 불러오지 못했습니다."));
    document.head.appendChild(script);
  });
  // 실패하면 다음에 다시 시도할 수 있게 비운다.
  loading.catch(() => {
    loading = null;
  });
  return loading;
}
