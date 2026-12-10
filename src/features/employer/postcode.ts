"use client";

/** 다음 우편번호 위젯. 시 · 도 · 시군구까지 받아 지역 코드로 쓴다(이력서 화면의 openPostcodeSearch 와 같은 스크립트). */
export interface PostcodePick {
  address: string;
  sido: string;
  sigungu: string;
}

type PostcodeData = { roadAddress: string; jibunAddress: string; buildingName?: string; sido: string; sigungu: string };

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (loading) return loading;
  loading = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";
    s.onload = () => resolve();
    s.onerror = () => { loading = null; s.remove(); reject(new Error("postcode load failed")); };
    document.body.appendChild(s);
  });
  return loading;
}

type PostcodeCtor = new (o: {
  oncomplete: (d: PostcodeData) => void;
  onclose?: (state: string) => void;
  width?: string;
  height?: string;
}) => { embed: (el: HTMLElement) => void };

/**
 * 화면 위에 겹친 층에 위젯을 넣어(embed) 연다. 새 창(.open())은 앱(웹뷰)에서 막히거나
 * 바깥 브라우저로 튕길 수 있어 웹 · 앱 모두 같은 방식으로 띄운다.
 * title: 창 머리 제목(기본 "근무지 주소 검색" — 업체 정보에서는 "업체 주소 검색").
 */
export function openPostcode(onPicked: (pick: PostcodePick) => void, title = "근무지 주소 검색") {
  const w = window as unknown as { daum?: { Postcode: PostcodeCtor } };
  const launch = () => {
    const layer = document.createElement("div");
    layer.setAttribute("role", "dialog");
    layer.setAttribute("aria-modal", "true");
    layer.setAttribute("aria-label", title);
    layer.style.cssText =
      "position:fixed;inset:0;z-index:1000;background:rgba(15,23,42,.45);display:flex;align-items:flex-end;justify-content:center;";
    const panel = document.createElement("div");
    panel.style.cssText =
      "width:100%;max-width:520px;height:min(640px,88dvh);background:#fff;border-radius:16px 16px 0 0;display:flex;flex-direction:column;overflow:hidden;padding-bottom:env(safe-area-inset-bottom);";
    const head = document.createElement("div");
    head.style.cssText = "display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #e2e8f0;font-weight:700;font-size:16px;color:#0f172a;";
    head.textContent = title;
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "닫기";
    close.style.cssText = "min-height:44px;padding:0 8px;font-weight:600;font-size:15px;color:#475569;";
    head.appendChild(close);
    const body = document.createElement("div");
    body.style.cssText = "flex:1;min-height:0;";
    panel.append(head, body);
    layer.appendChild(panel);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const remove = () => {
      layer.remove();
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") remove(); };
    close.addEventListener("click", remove);
    layer.addEventListener("click", (e) => { if (e.target === layer) remove(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(layer);
    new w.daum!.Postcode({
      width: "100%",
      height: "100%",
      oncomplete: (d) => {
        onPicked({ address: d.roadAddress || d.jibunAddress, sido: d.sido, sigungu: d.sigungu });
        remove();
      },
    }).embed(body);
    close.focus();
  };
  if (w.daum?.Postcode) return launch();
  loadScript().then(launch, () => alert("주소 검색을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요."));
}
