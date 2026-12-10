import Image from "next/image";
import { cn } from "@/lib/utils";

/*
  앱 홈 "다음 할 일" 카드의 3D 오리(확정안 12/7). 다섯 단계를 마친 만큼 자란다.
  마친 할 일 0 둥지 속 알 · 1 깨는 중 · 2 막 깨어남 · 3~4 파란 모자 · 5 다 자람(가방 들고 출발). 그림이 다섯이라 3 · 4 를 묶었다.
  그림은 모두 같은 384 캔버스(바닥선 · 가운데가 같다). 단계마다 조금씩 움직인다(움직임 줄이기면 멈춤, globals.css .ah-*).
*/
export const duckByDone = (done: number) => [0, 1, 2, 3, 3, 4][Math.max(0, Math.min(done, 5))];

const MOTION = ["", "ah-wobble", "ah-hop", "ah-bob", "ah-sway"];
/** 단계마다 보이는 크기(px). 알은 하늘색 칸에 비해 작아 보여 키우고, 다 자란 오리는 칸 위 여백을 남기게 줄였다 */
const FIT_DUCK = [164, 164, 155, 130, 110];
/** 칸 바닥에서 이만큼 위를 땅으로 두고 옅은 그림자 위에 세운다 */
const CARD_GROUND = 18;

const img = (src: string, cls?: string, priority = false) => (
  <Image src={src} alt="" width={384} height={384} priority={priority} className={cn("absolute inset-0 size-full", cls)} />
);

/** 단계 그림(알은 세 겹). 둘러싼 칸이 크기 · 자리를 정한다 */
function DuckLayers({ stage, priority = false }: { stage: number; priority?: boolean }) {
  return stage === 0 ? (
    // 둥지 안쪽 그림자 · 알 · 둥지 세 겹. 알만 둥근 바닥 조금 위를 축으로 흔들흔들
    <>
      {img("/app-home/duck3d-0-under.png", undefined, priority)}
      {img("/app-home/duck3d-0-egg.png", "ah-wobble origin-[49.7%_91%]", priority)}
      {img("/app-home/duck3d-0-nest2.png", undefined, priority)}
    </>
  ) : (
    img(stage === 1 ? "/app-home/duck3d-1b.png" : `/app-home/duck3d-${stage}.png`, cn(MOTION[stage], "origin-bottom"), priority)
  );
}

/** 하늘색 칸 오른쪽 아래 오리. 부모는 relative 여야 한다 */
export function CardDuck({ stage }: { stage: number }) {
  const size = FIT_DUCK[stage];
  return (
    <>
      <span
        aria-hidden
        className="absolute right-[34px] h-2.5 w-[52px] rounded-[50%] bg-[#1B2B4B]/10 blur-[2px]"
        style={{ bottom: CARD_GROUND - 5 }}
      />
      <span
        aria-hidden
        className="ah-swap pointer-events-none absolute block"
        style={{
          width: size,
          height: size,
          right: 60 - size / 2,
          bottom: CARD_GROUND - (size * 8) / 384,
        }}
      >
        <DuckLayers stage={stage} />
      </span>
    </>
  );
}

/**
 * 출석 체크 화면 맨 위 그림 칸의 오리(확정안 attendance.tsx 의 FinalDuck, 12/8 3차). 홈과 같은 단계 · 같은 그림을 가운데에 크게 세운다.
 * 칸 바닥에서 36px 위를 땅으로 두고 옅은 그림자 위에. 크기는 홈 카드의 1.25배라 단계마다 보이는 키가 비슷하다. 부모는 relative 여야 한다
 */
const HERO_DUCK = [205, 205, 194, 163, 146];
const HERO_GROUND = 36;

export function HeroDuck({ stage }: { stage: number }) {
  const size = HERO_DUCK[stage];
  return (
    <>
      <span
        aria-hidden
        className="absolute left-1/2 h-3 w-24 -translate-x-1/2 rounded-[50%] bg-[#1B2B4B]/10 blur-[3px]"
        style={{ bottom: HERO_GROUND - 6 }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute left-1/2 block -translate-x-1/2"
        style={{ width: size, height: size, bottom: HERO_GROUND - (size * 8) / 384 }}
      >
        <DuckLayers stage={stage} priority />
      </span>
    </>
  );
}

/** 크기 · 자리를 className 으로 받는 오리(직업진단 찾는 중 화면 등). 부모 칸 안에 그대로 그린다 */
export function DuckFigure({ stage, className }: { stage: number; className?: string }) {
  return (
    <span aria-hidden className={cn("pointer-events-none block", className)}>
      <span className="relative block size-full">
        <DuckLayers stage={stage} priority />
      </span>
    </span>
  );
}
