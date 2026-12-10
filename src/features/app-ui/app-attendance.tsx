import Link from "next/link";
import { Check } from "lucide-react";
import { kstTodayKey, summarizeAttendance, type AttendanceSummary } from "@/lib/app-shell/kst-days";
import { cn } from "@/lib/utils";
import { APP_HOME_STEP_IDS, loadAppHomeMember, loadAttendanceDays } from "@/services/app-home.service";
import { AttendanceCheckButton } from "./app-attendance-check";
import { duckByDone, HeroDuck } from "./app-home-duck";
import { AppScreenHeader } from "./app-screen-header";

/*
  앱 출석 체크(확정안 attendance.tsx, 12/8 3차). (site)/mypage/attendance/page.tsx 가 앱 요청일 때만 그린다.
  홈 출석 카드(출석한 뒤) · 앱 마이 출석 줄에서 온다.
  - 위: 오리 + 오늘 출석 단추. 오리는 확정안 최종(3a7492f · eff960f)대로 홈 다음 할 일과 같은 단계(다섯 단계를 마친 만큼)로 자란다 — 출석은 포인트만
  - 이번 주 도장 일곱 칸(월 ~ 일) · 이번 달 달력: point_ledger 의 실제 출석(한국 날짜)
  - 금액은 DB 규칙(point_rules attendance · 인증 뒤 첫 주) 그대로 — 확정안 300P 는 예시
  확정안에서 뺀 것: "7일 모두 출석 1,000P 더" — 운영에 그 규칙 · 지급이 없다(포인트 지급은 12차례 백엔드). 지난 기록 예시 문구.
*/

const DAYS = ["월", "화", "수", "목", "금", "토", "일"];
const n = (v: number) => v.toLocaleString("ko-KR");

export async function AppAttendance({ userId }: { userId: string }) {
  const todayKey = kstTodayKey();
  const [member, days] = await Promise.all([
    loadAppHomeMember(userId, true),
    loadAttendanceDays(userId, todayKey).catch((e) => {
      console.error("[app-attendance] 출석 기록 조회 실패", e);
      return null;
    }),
  ]);
  const attendance = member.attendance;
  const summary = days ? summarizeAttendance(days, todayKey) : null;
  const duck = duckByDone(APP_HOME_STEP_IDS.filter((id) => member.steps[id]).length);
  // 오늘 출석은 홈 카드와 같은 값(loadAttendance)을 먼저 본다
  const checked = attendance?.checkedToday ?? summary?.checkedToday ?? false;
  // 오늘 출석한 날이 도장에 아직 없으면(기록 읽기 실패 등) 더해 세지 않는다 — 실제 기록만 보인다
  const weekCount = summary?.weekCount ?? 0;

  return (
    // ah-tight: 큰 글씨일 때 카드 안 · 사이 · 양옆 여백을 줄인다(globals.css, 확정안 attendance.tsx 12/10)
    <div className="ah-tight mx-auto min-h-dvh max-w-xl bg-baro-field">
      <AppScreenHeader fallback="/" />
      <div className="space-y-4 px-5 pb-10">
        {/* 오늘 출석 */}
        <section className="rounded-card bg-white p-5">
          <div className="relative h-52 overflow-hidden rounded-card bg-[#EEF3FC]">
            <HeroDuck stage={duck} />
          </div>
          {!attendance ? (
            <p className="mt-5 text-body-1 break-keep text-slate-700">출석 정보를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
          ) : !attendance.verified ? (
            <>
              <h1 className="mt-5 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">휴대폰 인증하고 출석 포인트 받으세요</h1>
              <p className="mt-1 text-body-2 break-keep text-slate-700">
                {attendance.amount > 0
                  ? attendance.firstWeek
                    ? `인증하면 첫 주는 출석할 때마다 ${n(attendance.amount)}P가 쌓여요.`
                    : `인증하면 출석할 때마다 ${n(attendance.amount)}P가 쌓여요.`
                  : "교육포인트는 휴대폰 인증을 마친 회원에게 쌓여요."}
              </p>
              <Link href="/mypage/points" className="mt-5 flex h-14 w-full items-center justify-center rounded-xl bg-baro-blue text-body-1 font-semibold text-white">
                휴대폰 인증하기
              </Link>
            </>
          ) : attendance.amount <= 0 ? (
            // 관리자가 출석 규칙을 꺼 두었을 때: 단추 없이 기록만
            <>
              <h1 className="mt-5 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">출석 기록</h1>
              <p className="mt-1 text-body-2 break-keep text-slate-700">지금은 출석 포인트를 쉬고 있어요.</p>
            </>
          ) : (
            <>
              <h1 className="mt-5 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">
                {checked ? (weekCount > 0 ? `오늘 출석했어요 · 이번 주 ${weekCount}일째` : "오늘 출석했어요") : `오늘 출석하고 ${n(attendance.amount)}P 받으세요`}
              </h1>
              {attendance.firstWeek && !checked && (
                <p className="mt-1 text-body-2 break-keep text-slate-700">휴대폰 인증 뒤 첫 주라 더 많이 쌓여요.</p>
              )}
              <AttendanceCheckButton key={String(checked)} userId={userId} checkedToday={checked} amount={attendance.amount} />
            </>
          )}
        </section>

        {summary ? (
          <>
            <WeekCard summary={summary} amount={attendance?.verified && attendance.amount > 0 ? attendance.amount : null} />
            <MonthCard summary={summary} />
          </>
        ) : (
          <p className="rounded-card bg-white p-5 text-body-2 break-keep text-slate-600">출석 기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>
        )}
        <p className="px-1 text-body-3 break-keep text-slate-500">출석은 하루 한 번 할 수 있어요. 한국 시간 자정에 새 날이 시작돼요.</p>
      </div>
    </div>
  );
}

/** 이번 주 도장 일곱 칸(월 ~ 일). 오늘은 테두리, 출석한 날은 진한 칸에 체크 */
function WeekCard({ summary, amount }: { summary: AttendanceSummary; amount: number | null }) {
  return (
    <section className="rounded-card bg-white p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-title-3 font-semibold text-slate-900">이번 주 출석</h2>
        <p className="text-body-2 text-slate-600">
          <span className="font-semibold text-slate-900">{summary.weekCount}</span> / 7일
        </p>
      </div>
      <ol className="mt-4 grid grid-cols-7 gap-1 text-center">
        {DAYS.map((d, i) => {
          const on = summary.week[i];
          const isToday = i === summary.todayIndex;
          return (
            <li key={d} className="flex flex-col items-center gap-1.5">
              <span
                className={cn(
                  "flex size-10 items-center justify-center rounded-full",
                  on ? "bg-slate-800 text-white" : isToday ? "border-2 border-slate-800 text-slate-900" : "bg-slate-100 text-slate-400",
                )}
              >
                {on ? <Check className="size-5" strokeWidth={2.6} aria-hidden /> : <span className="text-body-3 font-medium">{i + 1}</span>}
              </span>
              <span className={cn("text-body-3", isToday ? "font-semibold text-slate-900" : "text-slate-600")}>
                {isToday ? "오늘" : d}
                <span className="sr-only">{on ? " 출석" : " 출석 안 함"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {amount !== null && (
        <p className="mt-5 flex justify-between gap-3 rounded-xl bg-baro-field px-4 py-4 text-body-2">
          <span className="text-slate-700">매일 출석</span>
          <span className="font-semibold text-slate-900">{n(amount)}P</span>
        </p>
      )}
    </section>
  );
}

/** 이번 달 달력: 출석한 날은 진한 동그라미, 오늘은 테두리 */
function MonthCard({ summary }: { summary: AttendanceSummary }) {
  const { month, monthDays } = summary;
  const on = new Set(monthDays);
  const cells = [...Array<null>(month.offset).fill(null), ...Array.from({ length: month.lastDay }, (_, i) => i + 1)];
  return (
    <section className="rounded-card bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-title-3 font-semibold whitespace-nowrap text-slate-900">{month.month}월 출석</h2>
        <p className="text-body-2 text-slate-600">
          <span className="font-semibold text-slate-900">{summary.monthCount}일</span> · {n(summary.monthPoints)}P 받았어요
        </p>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-y-2 text-center">
        {DAYS.map((d) => (
          <span key={d} aria-hidden className="pb-1 text-body-3 text-slate-500">
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <span key={`e${i}`} />;
          const done = on.has(d);
          const isToday = d === month.today;
          return (
            <span key={d} className="flex justify-center">
              <span
                className={cn(
                  "flex size-9 items-center justify-center rounded-full text-body-2",
                  done
                    ? "bg-slate-800 font-semibold text-white"
                    : isToday
                      ? "border-2 border-slate-800 font-semibold text-slate-900"
                      : d < month.today
                        ? "text-slate-500"
                        : "text-slate-400",
                )}
              >
                {/* span 의 aria-label 은 화면 읽기에서 무시되기도 해서 숨긴 글로 읽힌다(12/8 리뷰) */}
                <span aria-hidden>{d}</span>
                <span className="sr-only">{`${month.month}월 ${d}일${isToday ? " 오늘" : ""}${done ? " 출석" : ""}`}</span>
              </span>
            </span>
          );
        })}
      </div>
    </section>
  );
}
