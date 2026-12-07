import type { CSSProperties } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/*
  확정안 오리(12/7): 3D 로 정했다(2D 토글은 A · B · C 비교에만). 단계마다 조금씩 움직인다(움직임 줄이기면 멈춤, layout.tsx).
  - 0일 둥지 속 알: 둥지 안쪽 그림자 · 알 · 둥지 세 겹. 알만 둥지 안에서 흔들흔들(둥근 바닥 조금 위를 축으로 굴러가듯).
    알은 둥지에 가린 아래까지 온전한 알이라 기울어도 밑이 둥글다(12/7 "알 밑이 둥글지 않다")
  - 깨는 중: 통째로 살짝 흔들림 / 막 깨어남: 콩 뛰기 / 파란 모자: 숨 쉬듯 오르내림 / 다 자람: 좌우로 살랑
  그림은 모두 같은 384 캔버스(바닥선 · 가운데가 같다). 바깥 칸(className · style)이 자리 · 크기를 잡고, 움직임은 안쪽 그림에 건다
  (바깥 칸의 .zz-swap 과 겹치지 않게).
*/
/**
 * 확정안 3D 그림(12/7 "고워크처럼 그림"): 오리와 같은 3D 질감에 흰 · 파랑 + 노랑 조금(파랑 + 노란 P 동전 원칙).
 * 홈 추천 · 출석 카드, 완료 화면(공고 찾음 · 상담 신청 · 할인권), 지원금 · 이력서 첫 화면, 마이(출석 · 찜 · 지원 · 최근 본 · 상담 · 알림)에 쓴다. 그림은 256 정사각, 테두리 여백 4%
 */
export type ArtName = "briefcase" | "calendar" | "popper" | "check" | "coupon" | "pouch" | "resume" | "star" | "send" | "clock" | "headset" | "bell" | "learncard" | "assess" | "cert" | "gradcap";
export function Art({ name, className, priority = false }: { name: ArtName; className?: string; priority?: boolean }) {
  return <Image src={`/zz-home/ic3d-${name}.png`} alt="" width={256} height={256} priority={priority} aria-hidden className={cn("pointer-events-none", className)} />;
}

/**
 * 오리는 홈 "다음 할 일" 다섯 단계를 마친 만큼 자란다(12/7, 출석 대신. 출석은 포인트만).
 * 마친 할 일 0 알 · 1 깨는 중 · 2 막 깨어남 · 3~4 파란 모자 · 5 다 자람(가방 들고 출발). 그림이 다섯이라 3 · 4 를 묶었다
 */
export const duckBySteps = (done: number) => [0, 1, 2, 3, 3, 4][Math.min(done, 5)];

const MOTION = ["", "zz-wobble", "zz-hop", "zz-bob", "zz-sway"];
const img = (src: string, cls?: string, priority?: boolean) => (
  <Image src={src} alt="" width={384} height={384} priority={priority} className={cn("absolute inset-0 size-full", cls)} />
);

export function FinalDuck({ stage, className, style, priority = false }: { stage: number; className?: string; style?: CSSProperties; priority?: boolean }) {
  return (
    <span aria-hidden className={cn("pointer-events-none relative block", className)} style={style}>
      {stage === 0 ? (
        <>
          {img("/zz-home/duck3d-0-under.png", undefined, priority)}
          {img("/zz-home/duck3d-0-egg.png", "zz-wobble origin-[49.7%_91%]", priority)}
          {img("/zz-home/duck3d-0-nest2.png", undefined, priority)}
        </>
      ) : (
        img(stage === 1 ? "/zz-home/duck3d-1b.png" : `/zz-home/duck3d-${stage}.png`, cn(MOTION[stage], "origin-bottom"), priority)
      )}
    </span>
  );
}
