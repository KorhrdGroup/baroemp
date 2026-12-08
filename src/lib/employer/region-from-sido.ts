import type { Region } from "@/types";

/** 다음 우편번호 위젯의 sido("서울" · "강원특별자치도" · "전라남도" 등) → Region 코드 */
const PREFIXES: [string, Region][] = [
  ["서울", "seoul"], ["경기", "gyeonggi"], ["인천", "incheon"], ["강원", "gangwon"],
  ["충북", "chungbuk"], ["충청북", "chungbuk"], ["충남", "chungnam"], ["충청남", "chungnam"],
  ["대전", "daejeon"], ["세종", "sejong"], ["전북", "jeonbuk"], ["전라북", "jeonbuk"],
  ["전남", "jeonnam"], ["전라남", "jeonnam"], ["광주", "gwangju"], ["경북", "gyeongbuk"],
  ["경상북", "gyeongbuk"], ["경남", "gyeongnam"], ["경상남", "gyeongnam"], ["대구", "daegu"],
  ["울산", "ulsan"], ["부산", "busan"], ["제주", "jeju"],
];

export function regionFromSido(sido: string): Region | null {
  const s = sido.trim();
  if (!s) return null;
  return PREFIXES.find(([p]) => s.startsWith(p))?.[1] ?? null;
}
