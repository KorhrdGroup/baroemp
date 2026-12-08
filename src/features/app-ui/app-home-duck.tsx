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

const img = (src: string, cls?: string) => (
  <Image src={src} alt="" width={384} height={384} className={cn("absolute inset-0 size-full", cls)} />
);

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
        {stage === 0 ? (
          // 둥지 안쪽 그림자 · 알 · 둥지 세 겹. 알만 둥근 바닥 조금 위를 축으로 흔들흔들
          <>
            {img("/app-home/duck3d-0-under.png")}
            {img("/app-home/duck3d-0-egg.png", "ah-wobble origin-[49.7%_91%]")}
            {img("/app-home/duck3d-0-nest2.png")}
          </>
        ) : (
          img(stage === 1 ? "/app-home/duck3d-1b.png" : `/app-home/duck3d-${stage}.png`, cn(MOTION[stage], "origin-bottom"))
        )}
      </span>
    </>
  );
}
