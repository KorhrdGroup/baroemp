import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { AppScreenHeader } from "./app-screen-header";
import { BossBottomBar, BossScreen } from "./app-boss-parts";

/*
  앱 사장님 하위 화면에서 더 갈 수 없을 때(이용 제한 · 고칠 수 없는 공고) 보여 주는 안내 한 판(12/10).
  시안에는 없는 상태라 사장님 화면 모양(흰 바탕 · ← 뒤로 · 바닥 단추)에 맞춰 새로 그렸다.
*/
export function BossBlockedScreen({
  title = "이용이 제한되었어요",
  desc = "새 공고를 올리거나 지원자 정보를 볼 수 없어요. 고객센터(02-2135-6513)로 문의해 주세요.",
  href = "/employer",
  action = "사장님 홈으로",
}: {
  title?: string;
  desc?: string;
  href?: string;
  action?: string;
}) {
  return (
    <BossScreen white>
      <AppScreenHeader fallback="/employer" white />
      <div className="flex flex-1 flex-col items-center px-6 pt-16 text-center">
        <ShieldAlert className="size-12 text-slate-300" strokeWidth={1.6} aria-hidden />
        <h1 className="mt-4 text-title-3 font-bold break-keep text-slate-900">{title}</h1>
        <p className="mt-2 text-body-2 break-keep text-slate-600">{desc}</p>
      </div>
      <BossBottomBar>
        <Link href={href} className="flex h-14 items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
          {action}
        </Link>
      </BossBottomBar>
    </BossScreen>
  );
}
