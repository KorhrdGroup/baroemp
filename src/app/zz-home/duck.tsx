import type { CSSProperties } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/*
  확정안 오리(12/7): 3D 로 정했다(2D 토글은 A · B · C 비교에만). 단계마다 조금씩 움직인다(움직임 줄이기면 멈춤, layout.tsx).
  - 0일 둥지 속 알: 둥지 안쪽 그림자 · 알 · 둥지 세 겹. 알만 둥지 안에서 흔들흔들(둥근 바닥 조금 위를 축으로 굴러가듯).
    알은 둥지에 가린 아래까지 온전한 알이라 기울어도 밑이 둥글다(12/7 "알 밑이 둥글지 않다")
  - 1~2일 깨는 중: 통째로 살짝 흔들림 / 3~4일 아기 오리: 콩 뛰기 / 5~6일 어린 오리: 숨 쉬듯 오르내림 / 7일: 좌우로 살랑
  그림은 모두 같은 384 캔버스(바닥선 · 가운데가 같다). 바깥 칸(className · style)이 자리 · 크기를 잡고, 움직임은 안쪽 그림에 건다
  (바깥 칸의 .zz-swap 과 겹치지 않게).
*/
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
