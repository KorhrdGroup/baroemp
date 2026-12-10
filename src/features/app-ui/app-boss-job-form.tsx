"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { ADDRESS_DETAIL_MAX, EMPLOYER_SALARY_TYPES, EMPLOYER_WORK_TYPES, lowSalaryNotice, type EmployerJobForm } from "@/lib/employer/job-post";
import { DEADLINE_MAX_DAYS, WORK_HOURS_NEGOTIABLE, minHourlyWageFor } from "@/lib/employer/constants";
import { BOSS_CATEGORIES, DEADLINE_CHIPS, bossCategoryLabel, kstYmd, monthDayLabel, ymdAfterDays } from "@/lib/employer/app-view";
import { openPostcode } from "@/features/employer/postcode";
import { EmployerRulesCheck } from "@/features/employer/employer-rules-check";
import type { JobFormState } from "@/features/employer/employer-actions";
import { BOSS_AREA, BOSS_INPUT, BossChips, BossField, bossChip } from "./app-boss-parts";

/*
  앱 공고 올리기 · 고치기 3단계(확정안 boss.tsx NewJob, 12/10). ① 어떤 일 ② 언제 · 어디서 ③ 급여 · 마감. 진행 막대 · "1 / 3".
  저장은 넘겨받은 액션(웹과 같은 saveEmployerJobAction — 앱이면 완료 화면으로 보낸다)에 숨은 칸으로 모두 실어 보낸다.
  칸 검증 · 게시 전 거르기 · 최저시급 막기 · 담당자 기본값은 서버가 다시 한다(화면은 안내만). 서버가 돌려준 오류는 그 칸이 있는 단계로 돌아가 보여 준다.
  시안과 다른 점(운영 규칙 · 정책 3·4):
  - 근무지는 주소 검색(우편번호 위젯)으로 골라야 한다(지역 · 지도 좌표). 업체 정보 주소가 있으면 미리 채운다.
  - 근무 시간은 필수, "시간 협의" 알약을 둔다. 시급은 최저시급보다 적으면 다음으로 못 간다(일급 · 월급은 안내만).
  - 마감일은 60일 안(날짜 고르기 칸 범위). 담당자는 비우면 업체 담당자 → 대표자 이름.
  - 이용 규칙 동의 전 사장님은 3단계에 [필수] 동의 체크. 연락처를 적을 수 없다는 안내를 하는 일 칸 아래에.
  - 예전 공고의 "우대 사항" 글은 숨기지 않고 3단계에 칸으로 보여 준다(시안에는 칸이 없음).
*/

const STEPS = ["어떤 일인가요?", "언제, 어디서 일하나요?", "급여와 마감을 정해 주세요"];
const WORK_DAYS = ["월~금", "주말", "요일 협의"];
const n = (v: number) => v.toLocaleString("ko-KR");

/** 칸 → 그 칸이 있는 단계 */
const STEP_OF: Partial<Record<keyof EmployerJobForm, number>> = {
  title: 0,
  categoryKey: 0,
  description: 0,
  address: 1,
  addressDetail: 1,
  sido: 1,
  sigungu: 1,
  workType: 1,
  workDays: 1,
  workHours: 1,
  salaryType: 2,
  salaryAmount: 2,
  deadline: 2,
  preferred: 2,
  contactName: 2,
};

type Form = Omit<EmployerJobForm, "salaryAmount"> & { salary: string };

export interface BossJobFormView {
  jobId?: string;
  businessName: string;
  initial: EmployerJobForm;
  needsRules: boolean;
  /** 확인 대기 공고 고치기 */
  pendingReview?: boolean;
}

export function AppBossJobForm({ view, action }: { view: BossJobFormView; action: (prev: JobFormState, fd: FormData) => Promise<JobFormState> }) {
  const router = useRouter();
  const [state, submit, saving] = useActionState(action, {});
  const editing = Boolean(view.jobId);
  const [f, setF] = useState<Form>(() => {
    const { salaryAmount, ...rest } = view.initial;
    return { ...rest, salary: salaryAmount > 0 ? String(salaryAmount) : "" };
  });
  const [step, setStep] = useState(0);
  const [now] = useState(() => new Date());
  const [pickDate, setPickDate] = useState(() => Boolean(view.initial.deadline) && !DEADLINE_CHIPS.some((d) => ymdAfterDays(now, d.days) === view.initial.deadline));
  const [agreed, setAgreed] = useState(false);
  // 서버 오류: 저장할 때마다(nonce) 처음 걸린 단계로 돌아가고, 그 뒤 고친 칸의 오류는 감춘다
  const [seen, setSeen] = useState<number | undefined>(undefined);
  const [dirty, setDirty] = useState<Set<string>>(() => new Set());
  if (state.nonce !== seen) {
    setSeen(state.nonce);
    setDirty(new Set());
    const steps = Object.keys(state.errors ?? {}).map((k) => STEP_OF[k as keyof EmployerJobForm] ?? 0);
    if (steps.length > 0) setStep(Math.min(...steps));
  }
  const err = (k: keyof EmployerJobForm) => (dirty.has(k) ? undefined : state.errors?.[k]);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setDirty((d) => (d.has(k) ? d : new Set(d).add(k)));
  };

  const year = Number(kstYmd(now).slice(0, 4));
  const minWage = minHourlyWageFor(year);
  const pay = Number(f.salary || 0);
  const needsRules = view.needsRules || Boolean(state.needsRules);
  const ready = [
    Boolean(f.categoryKey && f.title.trim() && f.description.trim()),
    Boolean(f.address && f.workType && f.workDays.trim() && f.workHours.trim()),
    pay > 0 && (f.salaryType !== "hourly" || pay >= minWage) && Boolean(f.deadline) && (!needsRules || agreed),
  ];
  const last = step === STEPS.length - 1;
  const categories = BOSS_CATEGORIES.some((c) => c.id === f.categoryKey) || !f.categoryKey
    ? BOSS_CATEGORIES
    : [...BOSS_CATEGORIES, { id: f.categoryKey, label: bossCategoryLabel(f.categoryKey) }];
  const workDays = WORK_DAYS.includes(f.workDays) || !f.workDays ? WORK_DAYS : [...WORK_DAYS, f.workDays];
  const negotiable = f.workHours.trim() === WORK_HOURS_NEGOTIABLE;
  const showPreferred = Boolean(view.initial.preferred.trim()) || Boolean(state.errors?.preferred);
  const goBack = () => (window.history.length > 1 ? router.back() : router.push("/employer"));

  return (
    <form
      action={submit}
      // 칸에서 엔터를 눌러도 저장되지 않게(단계 화면이라 저장은 마지막 단추로만). 마지막 단계가 덜 채워졌어도 보내지 않는다
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
      onSubmit={(e) => {
        if (!last || !ready[2]) e.preventDefault();
      }}
      className="ah-tight mx-auto flex min-h-dvh max-w-xl flex-col bg-white"
    >
      {/* 숨은 칸: 서버 액션은 웹 폼과 같은 이름으로 받는다 */}
      {view.jobId && <input type="hidden" name="jobId" value={view.jobId} />}
      {(
        [
          ["title", f.title],
          ["categoryKey", f.categoryKey],
          ["address", f.address],
          ["addressDetail", f.addressDetail],
          ["sido", f.sido],
          ["sigungu", f.sigungu],
          ["workType", f.workType],
          ["salaryType", f.salaryType],
          ["salaryAmount", f.salary],
          ["workDays", f.workDays],
          ["workHours", f.workHours],
          ["description", f.description],
          ["preferred", f.preferred],
          ["deadline", f.deadline],
          ["contactName", f.contactName],
        ] as const
      ).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {f.midlifeWelcome && <input type="hidden" name="midlifeWelcome" value="on" />}
      {f.careerAny && <input type="hidden" name="careerAny" value="on" />}

      <header className="sticky top-0 z-10 -mt-[env(safe-area-inset-top)] bg-white pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between pr-5">
          <button type="button" onClick={goBack} aria-label="뒤로" className="flex h-14 items-center gap-1 px-2 text-body-1 font-medium text-slate-800">
            <ChevronLeft className="size-6" aria-hidden />
            뒤로
          </button>
          <span className="text-body-2 font-medium text-slate-600">
            {step + 1} / {STEPS.length}
          </span>
        </div>
        <div className="mx-5 h-1.5 overflow-hidden rounded-full bg-slate-200">
          <span className="block h-full rounded-full bg-baro-blue transition-[width] duration-300" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
      </header>

      <div key={step} className="ah-swap flex-1 space-y-7 px-5 pt-6 pb-10 [html[data-ah-big]_&]:space-y-6 [html[data-ah-big]_&]:pt-5">
        <div>
          <p className="text-body-2 font-semibold text-baro-blue">{editing ? "공고 고치기" : `${view.businessName} 이름으로 올라가요`}</p>
          <h1 className="mt-1 text-title-1 font-bold tracking-[-0.02em] break-keep text-slate-900">{STEPS[step]}</h1>
          {step === 0 && view.pendingReview && (
            <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-body-2 font-semibold break-keep text-amber-800">
              확인 중이에요(보통 하루 안). 걸린 말을 고쳐 저장하면 다시 확인해요.
            </p>
          )}
        </div>

        {step === 0 && (
          <>
            <BossChips label="직종" options={categories} value={f.categoryKey} onChange={(v) => set("categoryKey", v)} error={err("categoryKey")} />
            <BossField label="제목" error={err("title")}>
              <input value={f.title} maxLength={60} onChange={(e) => set("title", e.target.value)} placeholder="예: 주간 요양보호사 구해요" className={BOSS_INPUT} />
            </BossField>
            <BossField label="하는 일" error={err("description")}>
              <textarea
                value={f.description}
                maxLength={3000}
                onChange={(e) => set("description", e.target.value)}
                placeholder="예: 어르신 식사와 산책을 도와 드려요"
                className={BOSS_AREA}
              />
              <span className="mt-1.5 block text-body-3 break-keep text-slate-500">전화번호 · 카톡 같은 연락처는 적을 수 없어요. 지원은 바로 지원으로 받아요.</span>
            </BossField>
          </>
        )}

        {step === 1 && (
          <>
            <div>
              <p className="mb-2 text-body-2 font-semibold text-slate-800">근무지</p>
              <button
                type="button"
                onClick={() =>
                  openPostcode((p) => {
                    // 다른 건물로 바꾸면 예전 동 · 호수가 남아 틀린 위치로 게시되지 않게 상세 주소를 비운다
                    setF((x) => ({ ...x, address: p.address, sido: p.sido, sigungu: p.sigungu, addressDetail: p.address === x.address ? x.addressDetail : "" }));
                    setDirty((d) => new Set(d).add("address"));
                  })
                }
                className={cn(BOSS_INPUT, "flex h-auto min-h-13 items-center gap-2 py-3 text-left")}
              >
                <MapPin className="size-5 shrink-0 text-baro-blue" aria-hidden />
                <span className={cn("min-w-0 flex-1 break-keep", !f.address && "text-slate-400")}>{f.address || "눌러서 주소를 찾아 주세요"}</span>
                <span className="shrink-0 text-body-2 font-semibold text-baro-blue-600">{f.address ? "바꾸기" : "검색"}</span>
              </button>
              {err("address") && <p className="mt-1.5 text-body-2 font-semibold break-keep text-rose-600">{err("address")}</p>}
              {/* 상세 주소(선택): 주소를 고른 뒤 동 · 호수 · 층을 덧붙인다 */}
              <input
                aria-label="상세 주소"
                value={f.addressDetail}
                onChange={(e) => set("addressDetail", e.target.value)}
                maxLength={ADDRESS_DETAIL_MAX}
                placeholder="상세 주소 (선택) 예: 2층 201호"
                className={cn(BOSS_INPUT, "mt-2")}
              />
              {err("addressDetail") && <p className="mt-1.5 text-body-2 font-semibold break-keep text-rose-600">{err("addressDetail")}</p>}
            </div>
            <BossChips
              label="근무 형태"
              options={EMPLOYER_WORK_TYPES.map((t) => ({ id: t.key, label: t.label }))}
              value={f.workType}
              onChange={(v) => set("workType", v as Form["workType"])}
              error={err("workType")}
            />
            <BossChips label="근무 요일" options={workDays.map((d) => ({ id: d, label: d }))} value={f.workDays} onChange={(v) => set("workDays", v)} error={err("workDays")} />
            <fieldset>
              <legend className="mb-2 text-body-2 font-semibold text-slate-800">근무 시간</legend>
              <div className="flex gap-2">
                <input
                  value={negotiable ? "" : f.workHours}
                  disabled={negotiable}
                  maxLength={50}
                  onChange={(e) => set("workHours", e.target.value)}
                  placeholder={negotiable ? WORK_HOURS_NEGOTIABLE : "예: 09:00~13:00"}
                  aria-label="근무 시간"
                  className={cn(BOSS_INPUT, "min-w-0 flex-1 disabled:bg-slate-50")}
                />
                <button type="button" aria-pressed={negotiable} onClick={() => set("workHours", negotiable ? "" : WORK_HOURS_NEGOTIABLE)} className={cn(bossChip(negotiable), "h-13 shrink-0")}>
                  {negotiable && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                  {WORK_HOURS_NEGOTIABLE}
                </button>
              </div>
              {err("workHours") && <p className="mt-1.5 text-body-2 font-semibold break-keep text-rose-600">{err("workHours")}</p>}
            </fieldset>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <BossChips
                label="급여"
                options={EMPLOYER_SALARY_TYPES.map((t) => ({ id: t.key, label: t.label }))}
                value={f.salaryType}
                onChange={(v) => set("salaryType", v as Form["salaryType"])}
                error={err("salaryType")}
              />
              <div className="relative mt-3">
                <input
                  inputMode="numeric"
                  value={f.salary ? n(pay) : ""}
                  onChange={(e) => set("salary", e.target.value.replace(/\D/g, "").slice(0, 9))}
                  placeholder={f.salaryType === "hourly" ? n(minWage) : f.salaryType === "daily" ? "100,000" : "2,200,000"}
                  aria-label="급여 금액"
                  className={cn(BOSS_INPUT, "pr-10 text-right text-title-3 font-semibold")}
                />
                <span className="absolute top-1/2 right-4 -translate-y-1/2 text-body-1 font-medium text-slate-600">원</span>
              </div>
              {f.salaryType === "hourly" ? (
                <p className={cn("mt-2 text-body-2 break-keep", pay > 0 && pay < minWage ? "font-semibold text-rose-600" : "text-slate-500")}>
                  {pay > 0 && pay < minWage ? `${year}년 최저시급 ${n(minWage)}원보다 적어요.` : `${year}년 최저시급은 ${n(minWage)}원이에요.`}
                </p>
              ) : (
                <p className="mt-2 text-body-2 break-keep text-slate-500">일한 시간으로 나눠 최저시급({n(minWage)}원)보다 적지 않게 정해 주세요.</p>
              )}
              {/* 일급 · 월급이 너무 적으면 단위를 잘못 고른 것일 수 있어 안내만(웹 폼과 같게, 저장은 막지 않음) */}
              {lowSalaryNotice(f.salaryType, pay) && (
                <p role="status" className="mt-1.5 text-body-2 font-semibold break-keep text-amber-700">
                  {lowSalaryNotice(f.salaryType, pay)}
                </p>
              )}
              {err("salaryAmount") && <p className="mt-1.5 text-body-2 font-semibold break-keep text-rose-600">{err("salaryAmount")}</p>}
            </div>
            <fieldset>
              <legend className="mb-2 text-body-2 font-semibold text-slate-800">마감일</legend>
              <div className="flex flex-wrap gap-2">
                {DEADLINE_CHIPS.map((d) => {
                  const v = ymdAfterDays(now, d.days);
                  const on = !pickDate && f.deadline === v;
                  return (
                    <button
                      key={d.label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setPickDate(false);
                        set("deadline", v);
                      }}
                      className={bossChip(on)}
                    >
                      {on && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                      {d.label}
                    </button>
                  );
                })}
                <button type="button" aria-pressed={pickDate} onClick={() => setPickDate(true)} className={bossChip(pickDate)}>
                  {pickDate && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                  날짜 고르기
                </button>
              </div>
              {pickDate && (
                <input
                  type="date"
                  value={f.deadline}
                  min={ymdAfterDays(now, 0)}
                  max={ymdAfterDays(now, DEADLINE_MAX_DAYS)}
                  onChange={(e) => set("deadline", e.target.value)}
                  aria-label="마감 날짜"
                  className={cn(BOSS_INPUT, "mt-3")}
                />
              )}
              {f.deadline && <p className="mt-2 text-body-2 font-medium text-slate-700">{monthDayLabel(f.deadline)}까지 지원을 받아요.</p>}
              {err("deadline") && <p className="mt-1.5 text-body-2 font-semibold break-keep text-rose-600">{err("deadline")}</p>}
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-body-2 font-semibold text-slate-800">
                우대 사항 <span className="font-medium text-slate-500">(선택)</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["midlifeWelcome", "중장년 환영"],
                    ["careerAny", "경력 무관"],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} type="button" role="checkbox" aria-checked={f[k]} onClick={() => set(k, !f[k])} className={bossChip(f[k])}>
                    {f[k] && <Check className="size-4" strokeWidth={2.8} aria-hidden />}
                    {label}
                  </button>
                ))}
              </div>
              {showPreferred && (
                <textarea
                  value={f.preferred}
                  maxLength={1000}
                  onChange={(e) => set("preferred", e.target.value)}
                  aria-label="우대 사항 더 적기"
                  placeholder="예: 요양보호사 자격증, 인근 거주자"
                  className={cn(BOSS_AREA, "mt-3 min-h-24")}
                />
              )}
              {err("preferred") && <p className="mt-1.5 text-body-2 font-semibold break-keep text-rose-600">{err("preferred")}</p>}
            </fieldset>
            <BossField label="담당자 이름" optional error={err("contactName")}>
              <input value={f.contactName} maxLength={30} onChange={(e) => set("contactName", e.target.value)} className={BOSS_INPUT} />
              <span className="mt-1.5 block text-body-3 break-keep text-slate-500">비워 두면 업체 담당자나 대표자 이름으로 올라가요.</span>
            </BossField>
            {needsRules && (
              <div onChange={(e) => e.target instanceof HTMLInputElement && e.target.name === "rulesAgreed" && setAgreed(e.target.checked)}>
                <EmployerRulesCheck defaultChecked={agreed} inline />
              </div>
            )}
            {(state.error || (state.errors && Object.keys(state.errors).length > 0)) && (
              <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-body-2 font-semibold break-keep text-rose-700">
                {state.error ?? "빨간 글씨로 표시된 칸을 고쳐 주세요."}
              </p>
            )}
          </>
        )}
      </div>

      <div className="sticky bottom-0 grid grid-cols-[auto_1fr] gap-2 border-t border-slate-100 bg-white px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-8px_16px_-8px_rgba(15,23,42,0.08)]">
        <button
          type="button"
          disabled={saving}
          onClick={() => (step ? setStep(step - 1) : goBack())}
          className="h-14 rounded-xl border border-slate-300 px-6 text-body-1 font-medium text-slate-800"
        >
          {step ? "이전" : "취소"}
        </button>
        {last ? (
          <button
            type="submit"
            disabled={!ready[step] || saving}
            aria-busy={saving}
            className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
          >
            {saving ? "저장하는 중…" : editing ? "고친 내용 저장하기" : "공고 올리기"}
          </button>
        ) : (
          <button
            type="button"
            disabled={!ready[step]}
            onClick={() => {
              setStep(step + 1);
              window.scrollTo(0, 0);
            }}
            className="h-14 w-full rounded-xl bg-baro-blue text-body-1 font-semibold text-white disabled:bg-slate-200 disabled:text-slate-500"
          >
            다음
          </button>
        )}
      </div>
    </form>
  );
}
