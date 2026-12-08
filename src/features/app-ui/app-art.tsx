import Image from "next/image";
import { cn } from "@/lib/utils";

/*
  앱 3D 그림(확정안 duck.tsx Art 를 옮김, 12/8): 오리와 같은 3D 질감에 흰 · 파랑 + 노랑 조금(파랑 + 노란 P 동전 원칙).
  홈 추천 · 출석 · 바로가기 · 지원금 · 상담 카드, 뒤 차례의 완료 화면 · 마이 · 알림에 쓴다.
  그림은 public/app-home/ic3d-{이름}.png, 모두 256 정사각(테두리 여백 4%). 꾸밈 그림이라 화면 읽기에서는 건너뛴다.
*/
export type AppArtName =
  | "assess"
  | "bell"
  | "briefcase"
  | "calendar"
  | "cert"
  | "check"
  | "clock"
  | "coupon"
  | "gradcap"
  | "headset"
  | "learncard"
  | "popper"
  | "pouch"
  | "resume"
  | "send"
  | "star";

export function AppArt({ name, className, priority = false }: { name: AppArtName; className?: string; priority?: boolean }) {
  return (
    <Image
      src={`/app-home/ic3d-${name}.png`}
      alt=""
      width={256}
      height={256}
      priority={priority}
      aria-hidden
      className={cn("pointer-events-none", className)}
    />
  );
}
