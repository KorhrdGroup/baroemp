"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, FileText, Lock, Phone, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BossApplicantDetail, BossApplicantStatus, BossApplicantSummary } from "@/lib/employer/app-view";
import { BossConfirm, BossEmpty, BossHead, BossScreen } from "./app-boss-parts";
import { BossResumeSheet } from "./app-boss-resume-sheet";
import { BossApplicantSafety } from "./app-boss-applicant-safety";

/*
  앱 지원자 탭(확정안 boss.tsx ApplicantsTab, 12/10). 공고별로 모아 보고, 펼치면 짧은 이력서 · 번호(복사) · 지원 결과 단추.
  값은 (site)/employer/applicants/page.tsx 가, 열기 · 상태 바꾸기는 넘겨받은 액션(openAction · statusAction)이 한다.
  - 목록에는 이름 · 나이 · 동네 · 경력만. 펼치면 openAction 이 열람으로 바꾸고(새 지원일 때만) 연락처 · 이력서를 돌려준다.
  - 연락함은 다시 누르면 열람으로. 합격 · 불합격은 한 번 더 묻고, 정한 뒤에는 바꿀 수 없다(정책 5 — 서버도 막는다).
  - 번호 복사는 아래 탭 위 토스트(.ah-toast).
  시안과 다른 점: "가능(언제)"은 이력서 사본에 없어 "희망 직무"로, 사본이 지워졌으면 "보관 기간이 지나 이력서가 지워졌어요".
*/

const STATUS: Record<BossApplicantStatus, { label: string; tone: string }> = {
  submitted: { label: "새 지원", tone: "bg-blue-50 text-baro-blue" },
  viewed: { label: "열람", tone: "bg-slate-100 text-slate-600" },
  contacted: { label: "연락함", tone: "bg-amber-50 text-amber-700" },
  hired: { label: "합격", tone: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "불합격", tone: "bg-rose-50 text-rose-600" },
};
const PICKED: Record<"contacted" | "hired" | "rejected", string> = {
  contacted: "border-amber-400 bg-amber-50 text-amber-700",
  hired: "border-emerald-500 bg-emerald-50 text-emerald-700",
  rejected: "border-rose-400 bg-rose-50 text-rose-600",
};

export interface BossApplicantGroup {
  job: { id: string; title: string };
  applicants: BossApplicantSummary[];
}

type SettableStatus = "viewed" | "contacted" | "hired" | "rejected";

export function AppBossApplicants({
  groups,
  jobFilter,
  blocked = false,
  openAction,
  statusAction,
}: {
  groups: BossApplicantGroup[];
  /** ?job= 로 한 공고만 볼 때 */
  jobFilter?: string;
  blocked?: boolean;
  openAction: (applicationId: string) => Promise<{ ok: true; detail: BossApplicantDetail } | { ok: false; error: string }>;
  statusAction: (applicationId: string, jobId: string, status: SettableStatus) => Promise<{ ok: boolean; error?: string }>;
}) {
  const router = useRouter();
  const [opened, setOpened] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, BossApplicantDetail>>({});
  const [statuses, setStatuses] = useState<Record<string, BossApplicantStatus>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<{ id: string; s: "hired" | "rejected" } | null>(null);
  const [reading, setReading] = useState<{ detail: BossApplicantDetail; jobTitle: string } | null>(null);
  // 번호 복사 알림: n 은 같은 알림을 다시 띄우려는 번호, ok 는 복사 성공 여부(실패면 길게 눌러 복사 안내)
  const [copied, setCopied] = useState<{ n: number; ok: boolean } | null>(null);
  const [loading, startLoad] = useTransition();
  const [saving, startSave] = useTransition();

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), copied.ok ? 2000 : 3500);
    return () => clearTimeout(t);
  }, [copied]);

  const statusOf = (a: BossApplicantSummary) => statuses[a.id] ?? a.status;
  const setError = (id: string, msg: string) => setErrors((e) => ({ ...e, [id]: msg }));

  const toggle = (a: BossApplicantSummary) => {
    if (opened === a.id) {
      setOpened(null);
      return;
    }
    setOpened(a.id);
    setAsking(null);
    if (details[a.id]) return;
    startLoad(async () => {
      const r = await openAction(a.id);
      if (!r.ok) {
        setError(a.id, r.error);
        return;
      }
      setError(a.id, "");
      setDetails((d) => ({ ...d, [a.id]: r.detail }));
      if (statusOf(a) === "submitted") {
        setStatuses((s) => ({ ...s, [a.id]: "viewed" }));
        // 홈 · 알림의 새 지원 수가 맞게 화면 데이터도 새로
        router.refresh();
      }
    });
  };

  const setStatus = (a: BossApplicantSummary, next: SettableStatus) =>
    startSave(async () => {
      setError(a.id, "");
      const r = await statusAction(a.id, a.jobId, next);
      if (!r.ok) {
        setError(a.id, r.error ?? "바꾸지 못했어요.");
        return;
      }
      setStatuses((s) => ({ ...s, [a.id]: next }));
      setAsking(null);
      router.refresh();
    });

  const shown = groups.filter((g) => (!jobFilter || g.job.id === jobFilter) && g.applicants.length > 0);

  return (
    <BossScreen>
      <BossHead title="지원자" />
      {jobFilter && (
        <div className="px-5 pb-4">
          <Link href="/employer/applicants" className="inline-flex h-11 items-center rounded-full border border-slate-300 bg-white px-4 text-body-2 font-medium text-slate-700">
            모든 공고 지원자 보기
          </Link>
        </div>
      )}
      {blocked ? (
        <BossEmpty title="지원자 정보를 볼 수 없어요" desc="사업자가 이용 제한 상태예요. 고객센터(02-2135-6513)로 문의해 주세요." />
      ) : shown.length ? (
        <div className="space-y-5 px-5 pb-8 [html[data-ah-big]_&]:space-y-3">
          {shown.map(({ job, applicants }) => (
            <section key={job.id} className="rounded-card bg-white px-6 pt-6 pb-2 [html[data-ah-big]_&]:px-5 [html[data-ah-big]_&]:pt-5">
              <h2 className="text-title-3 font-bold break-keep text-slate-900">{job.title}</h2>
              <ul className="mt-2 divide-y divide-slate-100">
                {applicants.map((a) => {
                  const open = opened === a.id;
                  const status = statusOf(a);
                  const decided = status === "hired" || status === "rejected";
                  const cv = details[a.id];
                  return (
                    <li key={a.id} className="py-5 [html[data-ah-big]_&]:py-4">
                      <button type="button" aria-expanded={open} onClick={() => toggle(a)} className="flex w-full items-center gap-3 text-left">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-baro-field text-slate-500">
                          <UserRound className="size-6" aria-hidden />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-body-1 font-semibold text-slate-900">
                            {a.name} {a.age !== undefined && <span className="font-medium text-slate-600">{a.age}세</span>}
                          </span>
                          {(a.town || a.career) && (
                            <span className="mt-0.5 block text-body-2 break-keep text-slate-600">{[a.town, a.career].filter(Boolean).join(" · ")}</span>
                          )}
                        </span>
                        <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-body-3 font-semibold", STATUS[status].tone)}>{STATUS[status].label}</span>
                      </button>
                      <div
                        className={cn(
                          "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none",
                          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                        )}
                        inert={!open}
                      >
                        <div className="min-h-0 overflow-hidden">
                          <div className="mt-4 rounded-xl bg-baro-field p-5">
                            {!cv ? (
                              <p className="text-body-2 text-slate-600" aria-live="polite">
                                {errors[a.id] || (loading ? "이력서를 불러오는 중…" : "")}
                              </p>
                            ) : (
                              <>
                                {cv.purged ? (
                                  <p className="text-body-2 break-keep text-slate-600">보관 기간이 지나 이력서가 지워졌어요.</p>
                                ) : (
                                  <>
                                    {cv.intro && <p className="text-body-1 break-keep whitespace-pre-line text-slate-900">“{cv.intro}”</p>}
                                    <dl className={cn("space-y-2 text-body-2 break-keep", cv.intro && "mt-4")}>
                                      {[
                                        ["경력", cv.career],
                                        ["자격", cv.license],
                                        ["희망", cv.want],
                                        ["지원", cv.appliedText],
                                      ]
                                        .filter(([, v]) => v)
                                        .map(([k, v]) => (
                                          <div key={k} className="flex gap-3">
                                            <dt className="w-9 shrink-0 text-slate-500">{k}</dt>
                                            <dd className="font-medium text-slate-800">{v}</dd>
                                          </div>
                                        ))}
                                    </dl>
                                    <button
                                      type="button"
                                      onClick={() => setReading({ detail: cv, jobTitle: job.title })}
                                      className="mt-4 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-body-1 font-semibold text-slate-800"
                                    >
                                      <FileText className="size-5" aria-hidden />
                                      이력서 보기
                                    </button>
                                    {/* 확정안 12/9: 번호를 보여 주고 연락은 사장님 휴대폰으로. 앱에선 번호 복사만 */}
                                    {cv.phone && (
                                      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white py-2 pr-2 pl-3.5">
                                        <p className="flex min-w-0 items-center gap-1.5 text-body-2 font-semibold whitespace-nowrap text-slate-900 select-text">
                                          <Phone className="size-4 shrink-0 text-slate-500" aria-hidden />
                                          {cv.phone}
                                        </p>
                                        <button
                                          type="button"
                                          aria-label="번호 복사"
                                          onClick={() => {
                                            const show = (ok: boolean) => setCopied((c) => ({ n: (c?.n ?? 0) + 1, ok }));
                                            // 복사가 실제로 된 뒤에만 "복사했어요"(웹뷰 · 권한 문제로 clipboard 가 없거나 실패할 수 있다)
                                            if (!navigator.clipboard?.writeText) return show(false);
                                            navigator.clipboard.writeText(cv.phone ?? "").then(
                                              () => show(true),
                                              () => show(false),
                                            );
                                          }}
                                          className="flex h-11 shrink-0 items-center gap-1 rounded-lg bg-baro-field px-3 text-body-3 font-semibold text-slate-800"
                                        >
                                          <Copy className="size-4" aria-hidden />
                                          복사
                                        </button>
                                      </div>
                                    )}
                                  </>
                                )}
                                <p className="mt-6 text-body-2 font-semibold text-slate-700 [html[data-ah-big]_&]:mt-5">지원 결과</p>
                                <p className="mt-0.5 text-body-3 break-keep text-slate-500">
                                  {decided ? "결과를 알렸어요. 합격 · 불합격은 바꿀 수 없어요." : "연락한 뒤 눌러 주세요. 지원자 마이페이지에 그대로 보여요."}
                                </p>
                                <div className="mt-2 grid grid-cols-3 gap-2">
                                  {(["contacted", "hired", "rejected"] as const).map((s) => {
                                    const on = status === s;
                                    return (
                                      <button
                                        key={s}
                                        type="button"
                                        aria-pressed={on}
                                        disabled={saving || (decided && !on)}
                                        // 연락함은 다시 누르면 열람으로. 합격 · 불합격은 물어본 뒤 정하고 되돌리지 않는다
                                        onClick={() =>
                                          decided
                                            ? undefined
                                            : s === "contacted"
                                              ? setStatus(a, on ? "viewed" : "contacted")
                                              : setAsking({ id: a.id, s })
                                        }
                                        className={cn(
                                          "flex h-11 items-center justify-center gap-1 rounded-xl border text-body-2 font-semibold",
                                          on ? PICKED[s] : "border-slate-300 bg-white text-slate-800",
                                          decided && !on && "opacity-50",
                                        )}
                                      >
                                        {on && (decided ? <Lock className="size-4" aria-hidden /> : <Check className="size-4" strokeWidth={2.8} aria-hidden />)}
                                        {STATUS[s].label}
                                      </button>
                                    );
                                  })}
                                </div>
                                {asking?.id === a.id && (
                                  <div className="mt-3">
                                    <BossConfirm
                                      tone="white"
                                      title={`${a.name}님을 ${STATUS[asking.s].label}으로 표시할까요?`}
                                      desc="지원자 마이페이지에 바로 보이고, 한 번 정하면 바꿀 수 없어요."
                                      confirmLabel={STATUS[asking.s].label}
                                      confirmClass={asking.s === "hired" ? "bg-emerald-600" : "bg-rose-600"}
                                      busy={saving}
                                      onCancel={() => setAsking(null)}
                                      onConfirm={() => setStatus(a, asking.s)}
                                    />
                                  </div>
                                )}
                                {errors[a.id] && (
                                  <p role="alert" className="mt-2 text-body-2 font-semibold break-keep text-rose-600">
                                    {errors[a.id]}
                                  </p>
                                )}
                                {/* 지원자 신고 · 차단(스토어 검수 12/11). 구직자 쪽 거짓 공고 신고 · 차단과 짝 */}
                                <BossApplicantSafety applicationId={a.id} name={a.name} />
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <BossEmpty title="아직 지원자가 없어요" desc="공고를 올리면 지원자가 여기 모여요." />
      )}
      {reading && <BossResumeSheet detail={reading.detail} jobTitle={reading.jobTitle} onClose={() => setReading(null)} />}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--ah-toast-bottom,5.25rem)+env(safe-area-inset-bottom))] z-[60] flex justify-center px-5"
      >
        {copied && (
          <p key={copied.n} className="ah-toast flex w-full max-w-md items-center gap-2.5 rounded-2xl bg-slate-900/95 px-4 py-3.5 text-body-1 font-semibold text-white shadow-lg">
            {copied.ok && <Check className="size-5 shrink-0 text-blue-300" strokeWidth={2.8} aria-hidden />}
            {copied.ok ? "번호를 복사했어요" : "복사가 안 됐어요. 번호를 길게 눌러 복사해 주세요"}
          </p>
        )}
      </div>
    </BossScreen>
  );
}
