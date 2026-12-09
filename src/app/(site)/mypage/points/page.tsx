import type { Metadata } from "next";
import Link from "next/link";
import { Coins } from "lucide-react";
import { PageHead } from "@/components/layout/page-head";
import { EmptyState } from "@/components/common/empty-state";
import { requireUser } from "@/lib/auth/session";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getPointsSummary, POINT_GOALS } from "@/services/points.service";
import { PointPhoneVerify } from "@/features/points/point-phone-verify";
import { formatPhone } from "@/lib/utils/phone";
import { redirect } from "next/navigation";
import { pointsVisible } from "@/lib/app-shell/points-visible";
import { isAppRequest } from "@/lib/app-shell/is-app";
import { MY_POINT_TITLE, POINT_NAME, POINT_NAME_OBJ, POINT_NAME_TOPIC } from "@/lib/points/labels";
import { AppPoints } from "@/features/app-ui/app-points";
import { isCreditUseOff, listMyPointUseRequests } from "@/services/point-use.service";

export const metadata: Metadata = {
  title: `${MY_POINT_TITLE} | 한평생 바로취업`,
};

const DATE = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });

/** 인증 카드에 가입 때 받은 번호를 미리 채운다(본인 것만). */
async function loadDefaultPhone(userId: string): Promise<string> {
  const { data } = (await createAdminSupabaseClient()?.from("profiles").select("phone").eq("id", userId).maybeSingle()) ?? {
    data: null,
  };
  const phone = (data as { phone?: string | null } | null)?.phone;
  return phone ? formatPhone(phone) : "";
}

/**
 * 마이페이지 › 내 교육포인트 (웹 · 앱 공통). 한평생 교육포인트 설계안 v2.2.
 * - 휴대폰 인증 전: 인증 카드가 맨 위, "인증하면 받을 포인트"를 보여 준다.
 * - 인증 후: 잔액, 할인 단계까지 남은 포인트, 적립 내역, 30일 안 소멸 예정.
 * - 앱(12/8 3차부터): 확정안 모양의 앱 화면(features/app-ui/app-points.tsx)을 그린다.
 *   예전 앱 문구 정책: 앱 안에서 앱 밖 디지털 상품(온라인 강의) 구매를 권하면 애플 심사(3.1.1)에 걸려 "교육 상담 때 혜택"으로만 적었다.
 *   12/8 사용자 결정("시안대로, 애플 위험 감수")으로 앱 화면은 확정안처럼 쓰는 곳을 적는다(app-points.tsx 주석). 웹은 그대로.
 */
export default async function MyPointsPage() {
  const user = await requireUser("/mypage/points");
  const inApp = await isAppRequest();
  // 꺼 두었을 때(POINTS_HIDDEN=1)는 마이페이지로 돌려보낸다.
  if (!(await pointsVisible())) redirect("/mypage");
  const summary = await getPointsSummary(user.id).catch(() => null);
  // 앱은 확정안 모양(features/app-ui/app-points.tsx). 못 읽은 때도 앱 모양 안에서 알린다
  // 앱은 사용 신청 목록 · 학점은행제 스위치도 함께(12/9 교육포인트 쓰기 1단계). 웹은 쓰기가 없어 읽지 않는다
  if (inApp) {
    return (
      <AppPoints
        summary={summary}
        defaultPhone={summary && !summary.verified ? await loadDefaultPhone(user.id) : ""}
        requests={summary ? await listMyPointUseRequests(user.id) : []}
        creditOff={isCreditUseOff()}
      />
    );
  }
  if (!summary) {
    return (
      <div className="mx-auto max-w-3xl px-4.5 pt-10 pb-20 lg:px-8">
        <EmptyState icon={Coins} title={`${POINT_NAME_OBJ} 불러오지 못했어요`} description="잠시 후 다시 시도해주세요." />
      </div>
    );
  }

  const defaultPhone = summary.verified ? "" : await loadDefaultPhone(user.id);

  const nextGoal = POINT_GOALS.find((g) => summary.balance < g.amount);
  const goalMax = POINT_GOALS[POINT_GOALS.length - 1].amount;
  const pct = Math.min(100, Math.round((summary.balance / goalMax) * 100));

  return (
    <div className="draft3-theme page-fill flex flex-1 flex-col">
      <PageHead
        crumbs={[{ label: "마이페이지", href: "/mypage" }, { label: MY_POINT_TITLE }]}
        title={MY_POINT_TITLE}
        description="활동하면 쌓이고, 자격증 · 교육 과정을 할인받을 때 써요. 1P\u00a0=\u00a01원"
      />
      <div className="flex-1 bg-baro-page">
        <div className="mx-auto max-w-3xl space-y-5 px-4.5 pt-8 pb-20 lg:px-8">
          {!summary.verified && <PointPhoneVerify pending={summary.pendingIfVerified} defaultPhone={defaultPhone} />}

          <section className="rounded-2xl bg-white p-5 lg:p-6" aria-labelledby="point-balance">
            <div className="flex items-center gap-2 text-body-2 font-semibold text-slate-600">
              <Coins className="size-5 text-amber-500" aria-hidden />
              <span id="point-balance">지금 쓸 수 있는 {POINT_NAME}</span>
            </div>
            <p className="mt-2 text-[2.25rem] leading-tight font-extrabold text-slate-900">
              {summary.balance.toLocaleString("ko-KR")}
              <span className="ml-1 text-title-3 font-bold text-slate-500">P</span>
            </p>
            {summary.verified && summary.phoneTail && (
              <p className="mt-1 text-label-1 text-slate-500">인증 번호 끝자리 {summary.phoneTail}</p>
            )}

            <div className="mt-5">
              <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-baro-blue-600" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-2 flex justify-between text-label-1 text-slate-500">
                <span>0</span>
                <span>5만 · 자격증 절반 할인</span>
                <span>10만</span>
              </div>
              <p className="mt-3 text-body-2 text-slate-700">
                {nextGoal ? (
                  <>
                    <b>{(nextGoal.amount - summary.balance).toLocaleString("ko-KR")}P</b> 더 모으면 {nextGoal.label}을 받을 수 있어요.
                  </>
                ) : (
                  <>
                    {POINT_NAME_OBJ} 10만P 넘게 모았어요. 학점은행제 · 자격증 할인을 받을 수 있고, {POINT_NAME_TOPIC} 계속 쌓여요.
                  </>
                )}
              </p>
            </div>

            {summary.expiringSoon > 0 && (
              <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-body-3 font-semibold text-amber-800">
                30일 안에 {summary.expiringSoon.toLocaleString("ko-KR")}P가 사라져요.
              </p>
            )}
          </section>

          {!summary.verified && summary.pendingItems.length > 0 && (
            <section className="rounded-2xl bg-white p-5 lg:p-6" aria-labelledby="point-pending">
              <h2 id="point-pending" className="text-body-1 font-bold text-slate-900">
                인증하면 바로 받는 {POINT_NAME}
              </h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {summary.pendingItems.map((item) => (
                  <li key={item.label} className="flex justify-between py-2.5 text-body-2">
                    <span className="text-slate-700">{item.label}</span>
                    <span className="font-bold text-baro-blue-600">+{item.amount.toLocaleString("ko-KR")}P</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-2xl bg-white p-5 lg:p-6" aria-labelledby="point-how">
            <h2 id="point-how" className="text-body-1 font-bold text-slate-900">
              {POINT_NAME} 받는 방법
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {summary.rules
                .filter((r) => r.enabled && r.reason !== "attendance_first_week")
                .map((r) => (
                  <li key={r.reason} className="flex justify-between gap-3 py-2.5 text-body-2">
                    <span className="text-slate-700">
                      {r.label}
                      {r.reason === "attendance" && <span className="ml-1 text-label-1 text-slate-500">(인증 후 첫 7일은 하루 1,000P)</span>}
                      {r.reason === "apply" && <span className="ml-1 text-label-1 text-slate-500">(하루 3건 · 한 달 40건)</span>}
                    </span>
                    <span className="shrink-0 font-semibold text-slate-900">{r.amount.toLocaleString("ko-KR")}P</span>
                  </li>
                ))}
            </ul>
            <p className="mt-3 text-label-1 leading-relaxed text-slate-500">
              {POINT_NAME_TOPIC} 적립한 날부터 1년(휴대폰 인증 축하 포인트는 90일) 동안 쓸 수 있어요. 현금으로 바꾸거나 다른 사람에게 줄 수 없어요.
            </p>
          </section>

          <section className="rounded-2xl bg-white p-5 lg:p-6" aria-labelledby="point-history">
            <h2 id="point-history" className="text-body-1 font-bold text-slate-900">
              적립 내역
            </h2>
            {summary.history.length === 0 ? (
              <p className="mt-3 text-body-2 text-slate-500">
                아직 적립 내역이 없어요.{" "}
                <Link href="/assessment" className="font-semibold text-baro-blue-600 underline-offset-2 hover:underline">
                  직업진단부터 해볼까요?
                </Link>
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {summary.history.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-body-2 font-semibold text-slate-800">{row.label}</p>
                      <p className="text-label-1 text-slate-500">
                        {DATE.format(new Date(row.createdAt))}
                        {row.amount > 0 && row.expiresAt ? ` · ${DATE.format(new Date(row.expiresAt))}까지` : ""}
                      </p>
                    </div>
                    <span className={row.amount > 0 ? "shrink-0 font-bold text-baro-blue-600" : "shrink-0 font-bold text-slate-500"}>
                      {row.amount > 0 ? "+" : ""}
                      {row.amount.toLocaleString("ko-KR")}P
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="text-center text-label-1 text-slate-500">
            할인권으로 쓰는 기능은 곧 열려요. 지금 모은 {POINT_NAME_TOPIC} 그대로 쌓여 있어요.
          </p>
        </div>
      </div>
    </div>
  );
}
