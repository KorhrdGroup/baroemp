import { PointPhoneVerify } from "@/features/points/point-phone-verify";
import { relativeDayLabel } from "@/lib/app-shell/kst-days";
import { MY_POINT_TITLE, POINT_NAME, POINT_NAME_OBJ, POINT_NAME_TOPIC } from "@/lib/points/labels";
import { cn } from "@/lib/utils";
import type { PointsSummary } from "@/services/points.service";
import { MyCoin } from "./app-my-parts";
import { AppScreenHeader } from "./app-screen-header";

/*
  앱 교육포인트 내역(확정안 my.tsx MyPoints, 12/8 3차). (site)/mypage/points/page.tsx 가 앱 요청일 때만 그린다. 웹은 그대로.
  잔액 · 곧 사라짐 · 인증 전 받을 포인트 · 쌓고 쓴 내역은 웹과 같은 getPointsSummary. 인증 전이면 웹과 같은 인증 카드(PointPhoneVerify)가 맨 위.
  앱 문구: 이전에는 애플 심사(3.1.1) 때문에 "교육 상담 때 혜택"으로만 적었다. 12/8 사용자 결정("시안대로, 애플 위험 감수")에 따라
  확정안처럼 쓰는 곳(자격증 발급비 · 학점은행제 수강료)을 적되, 쓰기(사용 신청)는 아직 없어 "곧 열려요"로 적는다(웹 화면과 같은 말).
  확정안에서 아직 숨긴 것: "교육포인트 쓰기" 단추 · 사용 신청 카드 — 사용 신청 백엔드(12차례)가 생기면 아래 두 자리(AppPointsUseButton ·
  AppPointRequests)에 넣는다.
*/

const n = (v: number) => v.toLocaleString("ko-KR");

/** 잔액 카드 아래 "교육포인트 쓰기" 단추 자리(확정안 MyPoints). 사용 신청 화면이 생길 때까지 그리지 않는다 */
function AppPointsUseButton() {
  return null;
}

/** 사용 신청 목록 카드 자리(확정안 MyPoints "사용 신청" · RequestCard). 사용 신청 표가 생길 때까지 그리지 않는다 */
function AppPointRequests() {
  return null;
}

export function AppPoints({ summary, defaultPhone }: { summary: PointsSummary | null; defaultPhone: string }) {
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AppScreenHeader label="마이" />
      <h1 className="sr-only">{MY_POINT_TITLE}</h1>
      <div className="space-y-4 px-5 pb-10">
        {!summary ? (
          <p className="rounded-card bg-white p-5 text-body-1 break-keep text-slate-700">{POINT_NAME_OBJ} 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
        ) : (
          <PointsBody summary={summary} defaultPhone={defaultPhone} />
        )}
      </div>
    </div>
  );
}

function PointsBody({ summary, defaultPhone }: { summary: PointsSummary; defaultPhone: string }) {
  const spent = summary.history.some((r) => r.amount < 0);
  return (
    <>
      {!summary.verified && <PointPhoneVerify pending={summary.pendingIfVerified} defaultPhone={defaultPhone} />}

      <section className="rounded-card bg-white p-5">
        <p className="text-body-2 text-slate-700">{MY_POINT_TITLE}</p>
        <p className="mt-1 flex items-center gap-2 text-title-1 font-bold text-slate-900">
          <MyCoin />
          {n(summary.balance)}P
        </p>
        <p className="mt-2 text-body-2 break-keep text-slate-600">
          자격증 발급비 · 학점은행제 수강료에 쓰는 기능은 곧 열려요. 모은 {POINT_NAME_TOPIC} 그대로 쌓여 있어요. 1P는 1원이에요.
        </p>
        {summary.expiringSoon > 0 && (
          <p className="mt-3 rounded-xl bg-baro-field px-4 py-3 text-body-2 font-semibold text-slate-800">
            30일 안에 {n(summary.expiringSoon)}P가 사라져요.
          </p>
        )}
        <AppPointsUseButton />
      </section>

      {!summary.verified && summary.pendingItems.length > 0 && (
        <section className="rounded-card bg-white p-5">
          <h2 className="text-title-3 font-semibold text-slate-900">인증하면 바로 받는 {POINT_NAME}</h2>
          <ul className="mt-1 divide-y divide-slate-100">
            {summary.pendingItems.map((item) => (
              <li key={item.label} className="flex items-center justify-between gap-3 py-3.5">
                <span className="text-body-1 font-medium text-slate-900">{item.label}</span>
                <span className="shrink-0 text-body-1 font-semibold text-baro-blue-600">+{n(item.amount)}P</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AppPointRequests />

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
