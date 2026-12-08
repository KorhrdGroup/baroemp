import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/*
  구직활동 · 포인트. 포인트는 운영한다고 할 때 홈에서 보이는 만큼만 넣었다(잔액, B의 출석 · 이번 주 미션).
  적립 금액 · 사용처 · 받는 법 같은 자세한 내용은 아직 정해지지 않아 뺐다. 아래 기록은 모두 예시다.
*/

export const RECORDS = [
  { when: "오늘", title: "매일 출석", point: 300, isActivity: false },
  { when: "오늘", title: "요양보호사 공고에 지원", point: 0, isActivity: true },
  { when: "어제", title: "매일 출석", point: 300, isActivity: false },
  { when: "3일 전", title: "이번 주 미션 달성", point: 1_000, isActivity: true },
  { when: "5일 전", title: "7일 연속 출석", point: 1_000, isActivity: false },
  { when: "1주 전", title: "이력서 완성", point: 3_000, isActivity: true },
  { when: "1주 전", title: "직업진단 완료", point: 2_000, isActivity: true },
  { when: "2주 전", title: "지원금 찾기 완료", point: 1_000, isActivity: true },
  { when: "2주 전", title: "희망조건 입력", point: 1_000, isActivity: true },
  { when: "2주 동안", title: "그 밖의 매일 출석 10번", point: 3_000, isActivity: false },
];
export const RECENT = RECORDS.filter((r) => r.isActivity && !r.when.startsWith("2주"));
export const ACTIVITY_COUNT = RECENT.length;
export const POINTS = RECORDS.reduce((sum, r) => sum + r.point, 0);
const n = (v: number) => v.toLocaleString("ko-KR");

/**
 * A 안의 "다음 할 일": 포인트 설계안의 다섯 단계를 금액 없이 차례로만 빌려 왔다. 회원은 위 기록대로 넷을 마쳤다.
 * 처음 온 사람은 첫 단계부터(가입하면서 희망 조건을 적는다).
 */
// why 의 \u00a0: 좁은 칸(확정안 큰 글씨)에서 "맞는 / 일을"처럼 뜻 덩어리가 갈라지지 않게(12/8)
export const STEPS = [
  { label: "희망 조건 적기", why: "적어 두면 맞는\u00a0공고를 골라\u00a0드려요", href: "/signup", done: true },
  { label: "직업진단 받기", why: "나에게 맞는\u00a0일을 알아봐요", href: "/assessment", done: true },
  { label: "지원금 찾기", why: "받을\u00a0수\u00a0있는 지원금을 알아봐요", href: "/support", done: true },
  { label: "이력서 쓰기", why: "지원할\u00a0때 낼\u00a0이력서를 만들어요", href: "/resume", done: true },
  { label: "이력서 첨삭 받기", why: "지원하기 전에 이력서를 한\u00a0번\u00a0다듬어요", href: "/resume", done: false },
];

/**
 * B 이번 주 미션. base = 오늘 전까지 이번 주에 한 것(예시). 여기에 이 시안에서 본 · 찜한 · 지원한 공고 수를 더한다(toast.tsx useWeekCounts).
 * 공고 보기는 둘만 더 보면 채워지게 두어, 테스트 중에도 숫자가 오르고 채워지는 것을 볼 수 있다.
 */
export const MISSIONS = [
  { id: "views", label: "공고 5개 보기", base: 3, goal: 5 },
  { id: "saves", label: "마음에 드는 공고 찜하기", base: 0, goal: 1 },
  { id: "applies", label: "공고 1곳 지원하기", base: 0, goal: 1 },
] as const;

/** 포인트 쓰는 곳(설계안 12/1): 10만P = 한직훈 민간자격증 1개 쿠폰. 1P = 1원. B 홈에만 보인다(12/2 사용자 결정). 학점은행제는 확인 전이라 넣지 않는다. */
export const COUPON = { label: "민간자격증 1개 쿠폰", where: "한직훈에서 써요", cost: 100_000 };

/** 출석: 이번 주 어제까지 날마다 왔고, 오늘은 아직. 실제 요일로 센다(월 0 … 일 6). 12/4(금)이면 월~목 4일, 금 = 오늘(12/3). */
export const STREAK = (new Date().getDay() + 6) % 7;

/** A 안의 한 줄: 왼쪽 구직활동, 오른쪽 포인트(잔액만 보여 주고 누르는 곳은 없다). 처음 온 사람에게는 무엇이 생기는지만 알린다. */
/** action = 오른쪽 끝에 붙는 단추(A 출석, 12/2 레이아웃 다듬기: 출석 줄을 이 줄에 합쳐 맞춤 공고 제목이 첫 화면에 걸리게). */
/** onPoints = 포인트 칸을 누르면 할 일(확정안: B 의 교육포인트 쓰는 곳 시트, 12/4). 주면 구직활동 칸처럼 › 가 붙는다. */
/** 노란 동전 P(교육포인트 표시). 고워크처럼 포인트 숫자 앞에만 쓰는, 파랑 말고 유일한 색(12/7) */
export function Coin({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#FFC233] text-body-3 font-bold text-white shadow-[inset_0_-2px_0_rgba(0,0,0,0.12)]", className)}>
      P
    </span>
  );
}

export function ActivityStrip({ isNew, from, points = POINTS, action, onPoints, className }: { isNew: boolean; from: string; points?: number; action?: ReactNode; onPoints?: () => void; className?: string }) {
  if (isNew) {
    return (
      <Link href="/signup" className={cn("flex min-h-16 items-center justify-between gap-3 px-5 py-3", className)}>
        <span className="text-body-2 font-medium break-keep text-slate-800">구직활동을 하면 교육포인트가 쌓여요</span>
        <ChevronRight className="size-5 shrink-0 text-slate-600" aria-hidden />
      </Link>
    );
  }
  // 큰 글씨(12/8): 이름표가 칸보다 길면 "최근 7일 / 구직활동"처럼 낱말 단위로 넘긴다(한 줄로 밀면 › 가 가운데 구분선에 붙었다)
  const cell = (label: string, value: string, coin = false) => (
    <span className="min-w-0">
      <span className="block text-body-3 break-keep text-slate-700">{label}</span>
      <span className="mt-0.5 flex items-center gap-1.5 text-title-3 font-semibold text-slate-900">
        {coin && <Coin className="size-5 text-[0.6875rem]" />}
        {value}
      </span>
    </span>
  );
  // 큰 글씨(12/8): 줄이 19em 보다 좁으면(375 휴대폰 120%) 두 칸을 위아래로 쌓는다. 나란히 두면 "내 / 교육포인트"로 쪼개지고 › 가 구분선에 붙었다
  const stack = !action && "@max-[19em]:grid-cols-1";
  return (
    <div className={cn("@container", className)}>
    <ul className={cn("grid", action ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" : "grid-cols-2", stack)}>
      <li>
        <Link href={`/zz-home/activity?from=${from}`} className="flex min-h-18 items-center justify-between gap-1 py-3 pr-3 pl-5">
          {cell("최근 7일 구직활동", `${ACTIVITY_COUNT}번`)}
          <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
        </Link>
      </li>
      <li
        className={cn(
          "relative flex min-h-18 items-center before:absolute before:inset-y-4 before:left-0 before:w-px before:bg-slate-300",
          !action && "@max-[19em]:before:inset-x-5 @max-[19em]:before:top-0 @max-[19em]:before:bottom-auto @max-[19em]:before:h-px @max-[19em]:before:w-auto",
        )}
      >
        {onPoints ? (
          <button type="button" onClick={onPoints} className="flex min-h-18 w-full items-center justify-between gap-1 py-3 pr-3 pl-5 text-left">
            {cell("내 교육포인트", `${n(points)}P`, true)}
            <ChevronRight className="size-5 shrink-0 text-slate-500" aria-hidden />
          </button>
        ) : (
          <span className="py-3 pr-3 pl-5">{cell("내 교육포인트", `${n(points)}P`)}</span>
        )}
      </li>
      {action && <li className="flex items-center pr-5">{action}</li>}
    </ul>
    </div>
  );
}
