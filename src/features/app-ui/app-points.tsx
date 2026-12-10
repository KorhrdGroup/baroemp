import Link from "next/link";
import { PointPhoneVerify } from "@/features/points/point-phone-verify";
import { relativeDayLabel } from "@/lib/app-shell/kst-days";
import { MY_POINT_TITLE, POINT_NAME, POINT_NAME_OBJ, POINT_NAME_TOPIC } from "@/lib/points/labels";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import type { PointMission, PointsSummary } from "@/services/points.service";
import type { PointUseRequestRow } from "@/services/point-use.service";
import { MyCoin } from "./app-my-parts";
import { AppPointRequestCard } from "./app-point-use-parts";
import { AppScreenHeader } from "./app-screen-header";
import { appProfileHref } from "./app-steps";

/*
  앱 교육포인트 내역(확정안 my.tsx MyPoints, 12/8 3차). (site)/mypage/points/page.tsx 가 앱 요청일 때만 그린다. 웹은 그대로.
  잔액 · 곧 사라짐 · 인증 전 받을 포인트 · 쌓고 쓴 내역은 웹과 같은 getPointsSummary. 인증 전이면 웹과 같은 인증 카드(PointPhoneVerify)가 맨 위.
  앱 문구: 이전에는 애플 심사(3.1.1) 때문에 "교육 상담 때 혜택"으로만 적었다. 12/8 사용자 결정("시안대로, 애플 위험 감수")에 따라
  확정안처럼 쓰는 곳(자격증 발급비 · 학점은행제 수강료)을 적는다.
  12/9 교육포인트 쓰기 1단계: 잔액 카드 아래 "교육포인트 쓰기"(→ /mypage/points/use, 앱 전용) · "사용 신청" 목록(확정안 RequestCard).
  웹 화면은 쓰기가 없어 "곧 열려요" 그대로. 학점은행제 스위치(POINT_USE_CREDIT_OFF)면 쓰는 곳 문구에서 학점은행제를 "준비 중"으로.
*/

const n = (v: number) => v.toLocaleString("ko-KR");

/** 잔액 카드 아래 "교육포인트 쓰기" 단추(확정안 MyPoints). 인증 전에는 위 인증 카드가 먼저라 두지 않는다(쓰기 화면이 여기로 되돌려 보낸다) */
function AppPointsUseButton({ verified }: { verified: boolean }) {
  if (!verified) return null;
  return (
    <Link
      href="/mypage/points/use"
      className="mt-4 flex h-13 w-full items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white"
    >
      {POINT_NAME} 쓰기
    </Link>
  );
}

/** 사용 신청 목록(확정안 MyPoints "사용 신청" · RequestCard). 신청 · 사용 완료 · 취소 되돌림을 최근 순으로 */
function AppPointRequests({ requests }: { requests: PointUseRequestRow[] }) {
  if (requests.length === 0) return null;
  return (
    <section className="rounded-card bg-white p-5">
      <h2 className="text-title-3 font-semibold text-slate-900">사용 신청</h2>
      <div className="mt-1 divide-y divide-slate-100">
        {requests.map((r) => (
          <AppPointRequestCard key={r.id} request={r} className="rounded-none border-0 px-0 py-4" />
        ))}
      </div>
    </section>
  );
}

const VERIFY_ID = "point-verify";

/*
  받을 수 있는 교육포인트 목록(12/10 피드백: 홈의 교육포인트를 누르면 받을 수 있는 포인트를 줄줄이 두고 "지금 받기"로 이끈다. 토스 혜택 화면 참고).
  줄 = 켜 둔 적립 규칙(services/points.service PointMission). 이름 · 가는 곳은 여기서 정하고, 금액 · 받았는지는 서버 값 그대로.
  인증 전에 해 둔 활동은 "인증하면 받아요"로 인증 카드에 보낸다. 다 받은 줄은 아래로 내려 아직 받을 것이 먼저 보이게 한다.
*/
const MISSION_TEXT: Record<string, { title: string; sub?: string; href: string }> = {
  phone_verified: { title: "휴대폰 인증하기", href: `#${VERIFY_ID}` },
  profile: { title: "희망 조건 적기", href: appProfileHref(false, "/mypage/points") },
  assessment: { title: "직업진단 받기", href: "/assessment" },
  resume: { title: "이력서 쓰기", href: "/resume" },
  first_apply: { title: "처음 지원하기", href: "/jobs" },
  apply: { title: "일자리 지원하기", sub: "지원할 때마다", href: "/jobs" },
  attendance: { title: "출석하기", sub: "하루 한 번", href: "/mypage/attendance" },
};

function AppPointMissions({ missions, verified }: { missions: PointMission[]; verified: boolean }) {
  if (missions.length === 0) return null;
  const sorted = [...missions].sort((x, y) => Number(x.state === "done") - Number(y.state === "done"));
  const left = missions.filter((m) => m.state === "todo" || m.state === "waiting").reduce((sum, m) => sum + m.amount, 0);
  const pill = "flex h-11 shrink-0 items-center justify-center rounded-xl px-3.5 text-body-2 font-semibold whitespace-nowrap";
  return (
    <section className="rounded-card bg-white p-5">
      <h2 className="text-title-3 font-semibold break-keep text-slate-900">
        {left > 0 ? (
          <>
            지금 <span className="text-baro-blue-600">{n(left)}P</span> 더 받을 수 있어요
          </>
        ) : (
          `받을 수 있는 ${POINT_NAME}`
        )}
      </h2>
      <ul className="mt-2">
        {sorted.map((m) => {
          const text = MISSION_TEXT[m.reason] ?? { title: m.label, href: "/mypage/points" };
          const done = m.state === "done";
          // 인증 전에는 무엇을 해도 쌓이지 않는다 → 인증부터 하게 인증 카드로 보낸다(인증 줄 자체는 그대로)
          const href = !verified && m.reason !== "phone_verified" && m.state === "waiting" ? `#${VERIFY_ID}` : text.href;
          return (
            <li key={m.reason} className="flex items-center gap-3 py-2.5">
              <MyCoin className={cn("size-10 text-body-1", done && "opacity-40 grayscale")} />
              <span className="min-w-0 flex-1">
                <span className={cn("block text-body-1 font-semibold break-keep", done ? "text-slate-500" : "text-slate-900")}>{text.title}</span>
                <span className="block text-body-3 break-keep text-slate-600">
                  <span className={cn("font-semibold", done ? "text-slate-500" : "text-baro-blue-600")}>+{n(m.amount)}P</span>
                  {text.sub ? ` · ${text.sub}` : ""}
                </span>
              </span>
              {done ? (
                <span className={cn(pill, "gap-1 px-2 font-medium text-slate-500")}>
                  <Check className="size-4" aria-hidden />
                  {m.reason === "attendance" ? "오늘 받았어요" : "받았어요"}
                </span>
              ) : m.state === "waiting" ? (
                <a href={href} className={cn(pill, "bg-baro-blue-50 text-baro-blue-600")}>
                  인증하면 받아요
                </a>
              ) : href.startsWith("#") ? (
                <a href={href} className={cn(pill, "bg-baro-blue text-white")}>
                  지금 받기
                </a>
              ) : (
                <Link href={href} className={cn(pill, "bg-baro-blue text-white")}>
                  지금 받기
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function AppPoints({
  summary,
  defaultPhone,
  requests = [],
  creditOff = false,
}: {
  summary: PointsSummary | null;
  defaultPhone: string;
  requests?: PointUseRequestRow[];
  creditOff?: boolean;
}) {
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AppScreenHeader label="마이" />
      <h1 className="sr-only">{MY_POINT_TITLE}</h1>
      <div className="space-y-4 px-5 pb-10">
        {!summary ? (
          <p className="rounded-card bg-white p-5 text-body-1 break-keep text-slate-700">{POINT_NAME_OBJ} 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
        ) : (
          <PointsBody summary={summary} defaultPhone={defaultPhone} requests={requests} creditOff={creditOff} />
        )}
      </div>
    </div>
  );
}

function PointsBody({
  summary,
  defaultPhone,
  requests,
  creditOff,
}: {
  summary: PointsSummary;
  defaultPhone: string;
  requests: PointUseRequestRow[];
  creditOff: boolean;
}) {
  const spent = summary.history.some((r) => r.amount < 0);
  return (
    <>
      {!summary.verified && (
        <div id={VERIFY_ID} className="scroll-mt-16">
          <PointPhoneVerify pending={summary.pendingIfVerified} defaultPhone={defaultPhone} />
        </div>
      )}

      <section className="rounded-card bg-white p-5">
        <p className="text-body-2 text-slate-700">{MY_POINT_TITLE}</p>
        <p className="mt-1 flex items-center gap-2 text-title-1 font-bold text-slate-900">
          <MyCoin className="size-8" />
          {n(summary.balance)}P
        </p>
        {/* 확정안 문구. 학점은행제를 닫았으면(POINT_USE_CREDIT_OFF) 자격증만 쓴다고 적는다 */}
        <p className="mt-2 text-body-2 break-keep text-slate-600">
          {creditOff
            ? "자격증 발급비를 1만P부터 낼 수 있어요. 학점은행제 수강료는 준비 중이에요. 1P는 1원이에요."
            : "자격증 발급비 · 학점은행제 수강료를 1만P부터 낼 수 있어요. 1P는 1원이에요."}
        </p>
        {summary.expiringSoon > 0 && (
          <p className="mt-3 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold text-slate-800">
            30일 안에 {n(summary.expiringSoon)}P가 사라져요.
          </p>
        )}
        <AppPointsUseButton verified={summary.verified} />
      </section>

      <AppPointMissions missions={summary.missions} verified={summary.verified} />

      <AppPointRequests requests={requests} />

      <section className="rounded-card bg-white">
        <h2 className="px-5 pt-5 text-title-3 font-semibold text-slate-900">{spent ? "쌓고 쓴 내역" : "쌓인 내역"}</h2>
        {summary.history.length === 0 ? (
          <p className="px-5 pt-2 pb-5 text-body-2 break-keep text-slate-600">아직 쌓인 내역이 없어요. 출석하거나 희망 조건을 적으면 쌓여요.</p>
        ) : (
          <ul className="divide-y divide-slate-100 px-5 pb-2">
            {summary.history.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-4">
                <span className="min-w-0">
                  <span className="block text-body-1 font-medium break-keep text-slate-900">{r.label}</span>
                  <span className="mt-0.5 block text-body-3 text-slate-600">{relativeDayLabel(r.createdAt)}</span>
                </span>
                <span className={cn("shrink-0 text-body-1 font-semibold", r.amount < 0 ? "text-slate-500" : "text-slate-900")}>
                  {r.amount < 0 ? `-${n(-r.amount)}` : `+${n(r.amount)}`}P
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="px-1 text-body-3 break-keep text-slate-500">
        {POINT_NAME_TOPIC} 출석 · 지원 · 취업 준비 단계를 마칠 때 쌓여요. 쌓인 날부터 1년(휴대폰 인증 축하 포인트는 90일) 동안 쓸 수 있어요.
      </p>
    </>
  );
}
