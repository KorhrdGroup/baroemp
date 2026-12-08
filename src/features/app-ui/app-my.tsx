import Link from "next/link";
import { Check, ChevronRight, Coins, Headphones, MapPin, Plus, Settings, UserRound } from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { CONSULTATION_CHANNEL_LABELS } from "@/lib/consultation/constants";
import { consultStatusView, kstMonthDay, loginMethodText } from "@/lib/app-shell/my-view";
import { labelJobCategory, labelRegion, labelWorkType } from "@/lib/labels";
import { jobCategoryLabel } from "@/lib/jobs/job-category-groups";
import { getProfileRepository } from "@/lib/repositories";
import { cn } from "@/lib/utils";
import { maskPhone } from "@/lib/utils/phone";
import { APP_HOME_STEP_IDS, getAppHomeProfile, loadAppHomeMember, profileFilled } from "@/services/app-home.service";
import { listMyConsultations, loadAppMyCounts } from "@/services/app-my.service";
import { countRecentJobsForAlert, getJobAlertSettings } from "@/services/job-alert.service";
import { getPointsBadge } from "@/services/points.service";
import { AppArt, type AppArtName } from "./app-art";
import { AttendCard } from "./app-home-parts";
import { MyAlertsCard, MyCoin, MyLogoutRow, MyPointsAmount } from "./app-my-parts";
import { MyLinkRow } from "./app-my-row";
import { APP_STEPS, appProfileHref, appStepHref } from "./app-steps";

/*
  앱 전용 마이 첫 화면 — 확정안(draft/app-home 의 /zz-home/final my.tsx MyHome, 12/7~8). 웹 마이(/mypage)는 그대로.
  (site)/mypage/page.tsx 가 앱 요청(isAppRequest)일 때만 그린다. 로그인은 page 가 requireUser 로 이미 확인했다.
  순서: 머리(마이 · 톱니) → 인사 · 희망 조건 → 교육포인트 · 출석 → 찜 · 지원 · 최근 본 → 나의 취업 준비(홈 다음 할 일과 같은 5단계)
  → 상담 신청 내역 → 사장님 보드 → 알림 → 내 계정 → 약관.
  확정안에서 뺀 것: 사장님 모드 배너(범위 밖, 대신 웹 마이의 사장님 보드 카드를 같은 자리에), 글자 크기 줄(큰 글씨 차례), "받은 알림 ›"(알림함 차례), 앱 버전(설정 차례).
  색은 확정안대로 파랑 하나 + 노란 P 동전, 나머지는 무채색.
*/

/** 이 화면에서 연 하위 화면이 돌아올 곳(첫 설정 화면의 next) */
const MY_PATH = "/mypage";

export async function AppMyHome({ user }: { user: CurrentUser }) {
  const userId = user.id;
  const showPoints = await pointsVisible();
  const [profile, careerProfile, member, badge, counts, consults, alertSettings] = await Promise.all([
    getProfileRepository()
      .findById(userId)
      .catch(() => null),
    getAppHomeProfile(userId),
    loadAppHomeMember(userId, showPoints),
    showPoints ? getPointsBadge(userId) : Promise.resolve(null),
    loadAppMyCounts(userId),
    listMyConsultations(userId),
    getJobAlertSettings(userId),
  ]);
  // 알림 "모두 받기" 줄의 숫자. 웹 마이와 같이: 저장된 알림 조건, 없으면 희망 조건 지역으로 센다(켤 때 쓰는 지역과 같게)
  const recentJobCount = await countRecentJobsForAlert({
    region: alertSettings.region ?? careerProfile?.region,
    regionSigungu: alertSettings.region ? alertSettings.regionSigungu : undefined,
    jobCategories: alertSettings.jobCategories,
  }).catch(() => 0);

  const name = profile?.name?.trim() || user.name?.trim() || "회원";
  const loginText = loginMethodText(user.socialProvider);
  const filled = profileFilled(careerProfile);
  // 희망 조건 줄: 지역 · 직종 · 근무형태(확정안 wishText 와 같은 순서). 없으면 적으라고
  const wish = [
    careerProfile?.region ? labelRegion(careerProfile.region) : undefined,
    ...(careerProfile?.desiredJobCategories ?? []).slice(0, 2).map((c) => labelJobCategory(c) ?? jobCategoryLabel(c)),
    careerProfile?.desiredWorkTypes?.[0] ? labelWorkType(careerProfile.desiredWorkTypes[0]) : undefined,
  ].filter((x): x is string => Boolean(x));

  const doneCount = APP_HOME_STEP_IDS.filter((id) => member.steps[id]).length;
  const nextId = APP_HOME_STEP_IDS.find((id) => !member.steps[id]);
  const attendance = member.attendance;

  return (
    // 웹 마이 바깥 판(draft3-theme)과 나눠 앱 확정안 바탕(연회색 + 흰 카드)으로
    <div className="mx-auto min-h-dvh max-w-xl bg-baro-field">
      {/*
        머리줄: 위로 밀어도 남는다. 상태바 자리(앱 위쪽 줄이 비워 둔 흰 칸)를 같은 회색으로 덮고 그만큼 안쪽을 띄운다.
        톱니: 설정 화면은 3차 — 그때까지 내 정보(/mypage/account)로 둔다.
      */}
      <header className="sticky top-0 z-30 -mt-[env(safe-area-inset-top)] bg-baro-field pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center justify-between pr-2 pl-5">
          <h1 className="text-title-2 font-bold tracking-[-0.02em] text-slate-900">마이</h1>
          <Link href="/mypage/account" aria-label="설정" className="flex size-12 items-center justify-center text-slate-800">
            <Settings className="size-6" aria-hidden />
          </Link>
        </div>
      </header>

      <div className="space-y-4 px-5 pb-6">
        {/* 인사 · 희망 조건 */}
        <section className="rounded-card bg-white p-5">
          <div className="flex items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-500">
              <UserRound className="size-7" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title-3 font-semibold break-keep text-slate-900">{name}님</span>
              {loginText && <span className="mt-0.5 block text-body-2 text-slate-600">{loginText}</span>}
            </span>
          </div>
          <Link href={appProfileHref(filled, MY_PATH)} className="mt-4 flex items-center gap-3 rounded-xl bg-baro-field px-4 py-3.5">
            <MapPin className="size-5 shrink-0 text-slate-600" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-body-3 text-slate-600">희망 조건</span>
              <span className="block text-body-2 font-semibold break-keep text-slate-900">
                {wish.length > 0 ? wish.join(" · ") : "희망 지역 · 직종을 적어 주세요"}
              </span>
            </span>
            <span className="shrink-0 text-body-2 font-medium text-slate-700">{wish.length > 0 ? "바꾸기" : "적기"}</span>
          </Link>
        </section>

        {/* 교육포인트(포인트를 숨긴 때는 칸째 없음 — 웹 마이와 같은 pointsVisible). 못 읽으면(badge null) 잔액 칸도 감춘다 */}
        {showPoints && badge && (
          <section className="rounded-card bg-white p-5">
            <Link href="/mypage/points" className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-body-2 text-slate-700">내 교육포인트</span>
                <span className="mt-1 flex items-center gap-2 text-title-2 font-bold text-slate-900">
                  <MyCoin />
                  <MyPointsAmount key={badge.balance} balance={badge.balance} />
                </span>
              </span>
              <span className="flex items-center text-body-2 font-medium text-slate-700">
                내역
                <ChevronRight className="size-5 text-slate-400" aria-hidden />
              </span>
            </Link>
            {/* 포인트 쓰기 화면은 뒤 차례 — 그때까지 내역 화면으로 */}
            <Link
              href="/mypage/points"
              className="mt-4 flex h-13 w-full items-center justify-center gap-2 rounded-xl border border-slate-800 text-body-1 font-semibold text-slate-900"
            >
              <Coins className="size-5" aria-hidden />
              교육포인트 쓰기
            </Link>
            {/* 출석 줄: 홈 출석 카드와 같은 데이터 · 같은 누름(인증 전이면 인증으로). 출석 규칙을 꺼 두었으면(금액 0) 두지 않는다 */}
            {attendance && attendance.amount > 0 && (
              <div className="mt-2">
                <AttendCard
                  key={`${attendance.checkedToday}-${attendance.streak}`}
                  inset
                  userId={userId}
                  verified={attendance.verified}
                  checkedToday={attendance.checkedToday}
                  streak={attendance.streak}
                  amount={attendance.amount}
                  firstWeek={attendance.firstWeek}
                />
              </div>
            )}
          </section>
        )}

        {/* 찜 · 지원 · 최근 본. 세 탭 목록(/mypage/jobs?tab=)은 3차 — 그때까지 지금 있는 화면으로 */}
        <section className="rounded-card bg-white">
          <ul className="grid grid-cols-3">
            {(
              [
                { key: "saved", label: "찜한 공고", count: counts.saved, art: "star", href: "/mypage/bookmarks" },
                // 지원한 공고 목록 · 단계 바꾸기는 웹 마이 화면에만 있다(앱 마이에서는 ?view=web 으로 연다). 없으면 공고 찾기로
                {
                  key: "applied",
                  label: "지원한 공고",
                  count: counts.applied,
                  art: "send",
                  href: counts.applied > 0 ? "/mypage?view=web#mypage-applied" : "/jobs",
                },
                { key: "viewed", label: "최근 본 공고", count: counts.viewed, art: "clock", href: "/jobs" },
              ] satisfies { key: string; label: string; count: number; art: AppArtName; href: string }[]
            ).map((x, k) => (
              <li key={x.key} className={cn("relative", k > 0 && "before:absolute before:inset-y-5 before:left-0 before:w-px before:bg-slate-200")}>
                <Link href={x.href} className="flex min-h-22 flex-col items-center justify-center gap-0.5 py-4">
                  <AppArt name={x.art} className="mb-1 size-10" />
                  <span className="text-title-2 font-bold text-slate-900">{x.count.toLocaleString("ko-KR")}</span>
                  <span className="text-body-2 whitespace-nowrap text-slate-700">{x.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* 나의 취업 준비: 홈 다음 할 일과 같은 다섯 단계 · 같은 판정 · 같은 문구(app-steps) */}
        <section className="rounded-card bg-white pt-5 pb-2">
          <div className="flex items-baseline justify-between gap-3 px-5">
            <h2 className="text-title-3 font-semibold whitespace-nowrap text-slate-900">나의 취업 준비</h2>
            <p className="text-body-3 whitespace-nowrap text-slate-600">
              {APP_HOME_STEP_IDS.length}단계 중 {doneCount}단계 완료
            </p>
          </div>
          <ol className="mt-2">
            {APP_HOME_STEP_IDS.map((id, k) => {
              const step = APP_STEPS[id];
              const done = member.steps[id];
              const next = id === nextId;
              return (
                <li key={id}>
                  <Link
                    href={appStepHref(id, filled, MY_PATH)}
                    className={cn("mx-2 flex items-center gap-4 rounded-xl px-3 py-3.5", next && "bg-[#EEF3FC]")}
                  >
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-full text-body-2 font-semibold",
                        done ? "bg-baro-blue-50 text-baro-blue-600" : next ? "bg-baro-blue text-white" : "bg-white text-slate-700 ring-1 ring-slate-300",
                      )}
                    >
                      {done ? <Check className="size-4.5" strokeWidth={2.6} aria-hidden /> : k + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-body-1", done ? "font-medium text-slate-700" : "font-semibold text-slate-900")}>
                        {step.label}
                        <span className="sr-only">{done ? " (완료)" : next ? " (다음에 할 일)" : ""}</span>
                      </span>
                      {next && <span className="mt-0.5 block text-body-2 break-keep text-slate-700">{step.why}</span>}
                    </span>
                    {done ? (
                      <span className="shrink-0 rounded-md bg-baro-field px-2 py-0.5 text-body-3 font-semibold text-slate-600">완료</span>
                    ) : (
                      next && <span className="shrink-0 text-body-2 font-semibold text-baro-blue-600">지금 하기</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>

        {/* 상담 신청 내역(내 것만, 새것부터). 못 읽으면 칸째 감춘다(빈 상태로 "신청 없음"처럼 보이지 않게) */}
        {consults && (
          <section className="rounded-card bg-white pt-5 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5">
              <h2 className="flex items-center gap-2 text-title-3 font-semibold whitespace-nowrap text-slate-900">
                <AppArt name="headset" className="size-8 shrink-0" />
                상담 신청 내역
              </h2>
              <p className="text-body-3 whitespace-nowrap text-slate-600">무료 1:1 취업 상담</p>
            </div>
            {consults.length > 0 ? (
              <ul className="mt-2 divide-y divide-slate-100 px-5">
                {consults.map((c) => {
                  const view = consultStatusView(c.status);
                  if (!view) return null;
                  return (
                    <li key={c.id} className="flex items-center gap-3 py-4">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-1 font-semibold text-slate-900">1:1 취업 상담</span>
                        <span className="mt-0.5 block text-body-2 text-slate-600">
                          {kstMonthDay(c.createdAt)} 신청 · {CONSULTATION_CHANNEL_LABELS[c.channel] ?? "전화"} 상담
                        </span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-md px-2 py-1 text-body-3 font-semibold",
                          view.tone === "active" ? "bg-baro-blue-50 text-baro-blue-600" : "bg-baro-field text-slate-700",
                        )}
                      >
                        {view.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 px-5 pb-1 text-body-2 break-keep text-slate-600">아직 신청한 상담이 없어요. 혼자 찾기 어렵다면 상담사가 같이 찾아 드려요.</p>
            )}
            <Link href="/consulting" className="mx-2 mb-1 flex h-13 items-center justify-center gap-1.5 rounded-xl text-body-1 font-semibold text-slate-900">
              <Plus className="size-5" aria-hidden />새 상담 신청하기
            </Link>
          </section>
        )}

        {/* 사장님 보드: 웹 마이에 있는 카드를 같은 자리(상담 내역 아래 · 알림 위)에 확정안 배너 모양으로. 사장님 모드 바꾸기는 범위 밖 */}
        <Link href="/employer" className="flex w-full items-center gap-4 rounded-card bg-slate-800 p-5 text-left">
          <AppArt name="briefcase" className="size-12 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-body-2 font-medium break-keep text-slate-300">직원을 구하시나요?</span>
            <span className="mt-0.5 block text-title-3 font-semibold break-keep text-white">사장님 보드로 가기</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
        </Link>

        <MyAlertsCard
          settings={alertSettings}
          marketingConsent={profile?.marketingConsent ?? false}
          suggestedRegion={careerProfile?.region}
          recentJobCount={recentJobCount}
        />

        {/* 내 계정 */}
        <section className="rounded-card bg-white">
          <h2 className="px-5 pt-5 pb-1 text-title-3 font-semibold text-slate-900">내 계정</h2>
          <ul className="divide-y divide-slate-100 pb-1">
            <MyLinkRow href="/mypage/account" icon={UserRound} title="내 정보" value={maskPhone(profile?.phone)} />
            <MyLinkRow href="/support" icon={Headphones} title="고객센터" />
            <MyLogoutRow />
          </ul>
        </section>
        {/* 앱 버전은 3차 설정 화면에 둔다 */}
        <p className="flex gap-1.5 px-1 text-body-3 text-slate-500">
          <Link href="/terms">이용약관</Link>
          <span aria-hidden>·</span>
          <Link href="/privacy" className="font-semibold text-slate-600">
            개인정보처리방침
          </Link>
        </p>
      </div>
    </div>
  );
}
