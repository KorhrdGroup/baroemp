import Image from "next/image";

/*
  앱 홈 B안 맨 위 오리(A/B 테스트, lib/experiments/home-ab.ts). 12/11 피드백: 홈 첫인상이 약해 대표 오리를 맨 위에 크게.
  대표 오리 = 다섯 단계 가운데 다 자란 오리(가방 들고 출발, duck3d-4). 다음 할 일 카드의 자라는 오리와는 따로 늘 같은 모습이다.
  하늘색 칸 왼쪽에 인사, 오른쪽에 오리. 살랑살랑 움직인다(움직임 줄이기면 멈춤, globals.css .ah-sway).
*/
export function HomeHero({ name }: { name: string | null }) {
  return (
    <section
      aria-label="인사"
      // 12/11 피드백: 옅은 하늘색 한 가지는 회색 바탕과 섞여 보여, 왼위 옅은 하늘 → 오른아래 짙은 하늘 그라데이션 + 오리 뒤 흰 빛
      className="@container relative flex min-h-40 items-center overflow-hidden rounded-card bg-[linear-gradient(135deg,#E8F0FF_0%,#D6E4FF_55%,#BFD4FF_100%)] p-5 pr-32 [html[data-ah-big]_&]:pr-28"
    >
      <span aria-hidden className="pointer-events-none absolute -right-6 -bottom-10 size-48 rounded-full bg-white/55 blur-2xl" />
      <div className="relative min-w-0">
        <p className="text-body-2 font-semibold text-baro-blue-600">{name ? `${name}님, 반가워요` : "반가워요"}</p>
        <h1 className="mt-1 text-title-2 leading-[1.35] font-bold tracking-[-0.02em] break-keep text-slate-900">
          오늘도 함께
          <br />
          일자리 찾아봐요
        </h1>
      </div>
      {/* 바닥 그림자 + 오리. 큰 글씨에서는 글 칸을 넓히려 조금 작게 */}
      <span aria-hidden className="absolute right-[46px] bottom-4 h-3 w-14 rounded-[50%] bg-[#1B2B4B]/10 blur-[2px] [html[data-ah-big]_&]:right-9" />
      <span
        aria-hidden
        className="pointer-events-none absolute right-1 bottom-3 block size-36 [html[data-ah-big]_&]:size-28"
      >
        <Image
          src="/app-home/duck3d-4.png"
          alt=""
          width={384}
          height={384}
          priority
          className="ah-sway absolute inset-0 size-full origin-bottom"
        />
      </span>
    </section>
  );
}
