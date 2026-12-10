import Link from "next/link";
import { Bell, ChevronRight, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { BOSS_CATEGORIES } from "@/lib/employer/app-view";
import { MapCategoryIcon } from "./app-job-map-parts";
import { BossHead, BossScreen } from "./app-boss-parts";

/*
  앱 사장님 홈(확정안 boss.tsx BossHome, 12/10). 모양만 — 값은 (site)/employer/page.tsx 가 서비스에서 읽어 넘긴다.
  사업자 확인 카드(전/후) → "어떤 직원을 구하세요?" 직종 여덟 칸(누르면 공고 올리기 ?cat=) · 공고 올리기
  → 새 지원자(최대 셋) · 게시 중인 공고 수. 머리 종은 사장님 알림(/employer/alerts), 알림 목록에 보일 것이 있으면 빨간 점(알림 설정을 따름).
  시안과 다른 점: 이용 제한된 사업자는 확인 카드 자리에 제한 안내(공고 · 지원자를 막는 웹 보드와 같은 규칙).
*/

export interface BossHomeView {
  business: { name: string; numberText: string } | null;
  blocked: boolean;
  freshCount: number;
  /** 종 빨간 점: 사장님 알림 목록에 보일 것이 있을 때(알림 설정에서 끈 종류는 뺌) */
  hasAlerts: boolean;
  newest: { id: string; jobId: string; name: string; age?: number; town?: string; jobTitle: string }[];
  hasJobs: boolean;
  hasApplicants: boolean;
  openCount: number;
}

const postHref = (cat?: string) => `/employer/jobs/new${cat ? `?cat=${cat}` : ""}`;

export function AppBossHome({ view }: { view: BossHomeView }) {
  const { business, blocked, freshCount, hasAlerts, newest, hasJobs, hasApplicants, openCount } = view;
  return (
    <BossScreen>
      <BossHead
        title="홈"
        right={
          <Link
            href="/employer/alerts"
            aria-label={hasAlerts ? "알림, 새 알림 있음" : "알림"}
            className="relative flex size-12 items-center justify-center text-slate-800"
          >
            <Bell className="size-6" aria-hidden />
            {hasAlerts && <span aria-hidden className="absolute top-2.5 right-2.5 size-2.5 rounded-full bg-rose-500 ring-2 ring-baro-field" />}
          </Link>
        }
      />
      <div className="space-y-5 px-5 pt-1 pb-8 [html[data-ah-big]_&]:space-y-3">
        {blocked ? (
          <div className="flex items-start gap-4 rounded-card bg-rose-50 p-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-white text-rose-600">
              <ShieldAlert className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title-3 font-semibold text-rose-700">이용이 제한되었어요</span>
              <span className="mt-0.5 block text-body-2 break-keep text-slate-700">새 공고를 올리거나 지원자 정보를 볼 수 없어요. 고객센터(02-2135-6513)로 문의해 주세요.</span>
            </span>
          </div>
        ) : business ? (
          <div className="flex items-center gap-4 rounded-card bg-white p-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <ShieldCheck className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body-1 font-semibold break-keep text-slate-900">{business.name}</span>
              <span className="mt-0.5 block text-body-2 text-slate-600">
                사업자 확인 완료 · <span className="whitespace-nowrap">{business.numberText}</span>
              </span>
            </span>
          </div>
        ) : (
          <Link href="/employer/register" className="flex items-center gap-4 rounded-card bg-white p-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <ShieldCheck className="size-6" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-title-3 font-semibold text-slate-900">사업자 확인하기</span>
              <span className="mt-0.5 block text-body-2 break-keep text-slate-600">공고를 올리려면 사업자 확인이 필요해요</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
          </Link>
        )}

        {!blocked && (
          <section className="rounded-card bg-white p-6">
            <h2 className="text-title-3 font-bold break-keep text-slate-900">어떤 직원을 구하세요?</h2>
            <p className="mt-1 text-body-2 break-keep text-slate-600">직종을 누르면 바로 공고를 쓸 수 있어요.</p>
            <ul className="mt-6 grid grid-cols-4 gap-x-2 gap-y-5 [html[data-ah-big]_&]:mt-5 [html[data-ah-big]_&]:gap-y-4">
              {BOSS_CATEGORIES.map((c) => (
                <li key={c.id}>
                  <Link href={postHref(c.id)} className="flex flex-col items-center gap-2">
                    <span className="flex aspect-square w-full max-w-16 items-center justify-center rounded-2xl bg-baro-field">
                      <MapCategoryIcon id={c.id} className="size-9" />
                    </span>
                    <span className="text-center text-body-3 font-medium break-keep text-slate-800">{c.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link
              href={postHref()}
              className="mt-7 flex h-14 items-center justify-center gap-1.5 rounded-xl bg-baro-blue text-body-1 font-semibold text-white [html[data-ah-big]_&]:mt-5"
            >
              <Plus className="size-5" aria-hidden />
              공고 올리기
            </Link>
          </section>
        )}

        {/* 확정안 12/9: 숫자 셋(더보기와 겹친다) 대신 새로 지원한 사람을 바로. 사장님이 제일 먼저 할 일이라서 */}
        <section className="rounded-card bg-white p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-title-3 font-bold text-slate-900">
              새 지원자 {freshCount > 0 && <span className="text-baro-blue">{freshCount}</span>}
            </h2>
            {hasApplicants && (
              <Link href="/employer/applicants" className="flex items-center text-body-2 font-medium text-slate-600">
                전체 보기
                <ChevronRight className="size-5 text-slate-400" aria-hidden />
              </Link>
            )}
          </div>
          {newest.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {newest.map((a) => (
                <li key={a.id}>
                  <Link href={`/employer/applicants?job=${a.jobId}`} className="flex items-center gap-3 py-3.5">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-baro-field text-body-1 font-bold text-slate-700">
                      {a.name.slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-1 font-semibold text-slate-900">
                        {a.name}
                        {(a.age !== undefined || a.town) && (
                          <span className="font-medium text-slate-600"> · {[a.age !== undefined ? `${a.age}세` : "", a.town].filter(Boolean).join(" · ")}</span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-body-2 text-slate-600 [html[data-ah-big]_&]:whitespace-normal">{a.jobTitle}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-body-2 break-keep text-slate-600">
              {blocked
                ? "이용 제한 중에는 지원자를 볼 수 없어요."
                : hasJobs
                  ? "새로 지원한 사람은 모두 확인했어요."
                  : "공고를 올리면 지원한 사람을 여기서 바로 볼 수 있어요."}
            </p>
          )}
          {hasJobs && (
            <Link href="/employer/jobs" className="mt-4 flex h-13 items-center justify-between rounded-xl bg-baro-field px-4 text-body-1 font-semibold text-slate-900">
              <span>
                게시 중인 공고 <span className="text-baro-blue">{openCount}</span>개
              </span>
              <ChevronRight className="size-5 text-slate-400" aria-hidden />
            </Link>
          )}
        </section>
      </div>
    </BossScreen>
  );
}
