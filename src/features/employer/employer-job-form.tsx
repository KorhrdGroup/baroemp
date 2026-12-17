"use client";

import { useActionState, useState } from "react";
import { Check, Lightbulb, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { ADDRESS_DETAIL_MAX, EMPLOYER_SALARY_TYPES, EMPLOYER_WORK_TYPES, lowSalaryNotice, type EmployerJobForm } from "@/lib/employer/job-post";
import { MIN_HOURLY_WAGE, WORK_HOURS_NEGOTIABLE } from "@/lib/employer/constants";
import { saveEmployerJobAction, type JobFormState } from "./employer-actions";
import { EmployerRulesCheck } from "./employer-rules-check";

/** 안내용 최저시급(표의 가장 최근 해). 저장 막기는 서버가 그해 값으로 한다. */
const MIN_WAGE_YEAR = Math.max(...Object.keys(MIN_HOURLY_WAGE).map(Number));
const MIN_WAGE = MIN_HOURLY_WAGE[MIN_WAGE_YEAR];

/**
 * 급여 칸. 월급 50만 원 · 일급 3만 원 미만이면 단위를 잘못 고른 것일 수 있어 "월급이 맞나요?"를 띄운다(정책 4: 막지 않고 안내만).
 * 시급이 최저시급보다 적은 것은 서버가 막는다.
 */
function SalaryField({ defaultType, defaultAmount, error }: { defaultType: string; defaultAmount: string; error: React.ReactNode }) {
  const [type, setType] = useState(defaultType);
  const [amount, setAmount] = useState(defaultAmount);
  const notice = lowSalaryNotice(type, Number(amount.replace(/[,\s원]/g, "")));
  return (
    <div><Label htmlFor="salaryType">급여</Label>
      <div className="flex gap-2">
        <NativeSelect id="salaryType" name="salaryType" value={type} onChange={(e) => setType(e.target.value)} className="w-28">
          {EMPLOYER_SALARY_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </NativeSelect>
        <div className="relative flex-1">
          <Input name="salaryAmount" aria-label="급여 금액" inputMode="numeric" className="pr-9" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="예: 12000" aria-describedby={notice ? "salary-notice" : undefined} />
          <span aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-body-2 font-semibold text-slate-500">원</span>
        </div>
      </div>
      {notice && <p id="salary-notice" role="status" className="mt-1.5 text-body-3 font-semibold break-keep text-amber-700">{notice}</p>}
      <Help>
        숫자만 써 주세요. {MIN_WAGE_YEAR}년 최저시급은 {MIN_WAGE.toLocaleString("ko-KR")}원이에요(시급은 이보다 적게 쓸 수 없어요).
        일급 · 월급도 일한 시간으로 나눠 최저시급보다 적지 않게 정해 주세요.
      </Help>{error}</div>
  );
}

/** 근무 시간 칸 + "시간 협의" 단추(정책 3: 근무 시간은 필수, 정하지 않았으면 시간 협의). */
function WorkHoursField({ defaultValue, error }: { defaultValue: string; error: React.ReactNode }) {
  const [value, setValue] = useState(defaultValue);
  const negotiable = value.trim() === WORK_HOURS_NEGOTIABLE;
  return (
    <div><Label htmlFor="workHours">근무 시간</Label>
      <div className="flex gap-2">
        <Input id="workHours" name="workHours" value={value} onChange={(e) => setValue(e.target.value)} placeholder="예: 09:00~13:00" className="flex-1" />
        <button type="button" aria-pressed={negotiable}
          onClick={() => setValue(negotiable ? "" : WORK_HOURS_NEGOTIABLE)}
          className={negotiable
            ? "h-11 shrink-0 rounded-full bg-baro-blue-50 px-4 text-body-3 font-semibold text-baro-blue-600"
            : "h-11 shrink-0 rounded-full bg-slate-100 px-4 text-body-3 font-semibold text-slate-700"}>
          {WORK_HOURS_NEGOTIABLE}
        </button>
      </div>{error}</div>
  );
}
import { openPostcode } from "./postcode";

/** 번호 붙은 묶음 카드. 한 카드에 비슷한 칸끼리 모아 어디까지 썼는지 보이게 한다. */
function Section({ n, title, hint, children, delay }: { n: number; title: string; hint?: string; children: React.ReactNode; delay: number }) {
  return (
    <section className="mp-rise rounded-card bg-white p-6 sm:p-8" style={{ ["--mp-d" as string]: `${delay}ms` }}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-baro-blue-50 text-body-3 font-bold text-baro-blue">
          {n}
        </span>
        <div>
          <h2 className="text-title-3 font-bold text-slate-900">{title}</h2>
          {hint && <p className="mt-0.5 text-body-3 font-medium break-keep text-slate-600">{hint}</p>}
        </div>
      </div>
      <div className="mt-6 space-y-5">{children}</div>
    </section>
  );
}

/** 칸 아래 작은 도움말. */
function Help({ children }: { children: React.ReactNode }) {
  return <p className="mt-1.5 text-body-3 font-medium break-keep text-slate-500">{children}</p>;
}

/** 눌러서 켜고 끄는 꼬리표(속은 체크박스라 폼 값은 그대로). */
function Toggle({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="group flex h-11 cursor-pointer items-center gap-1.5 rounded-full bg-slate-100 px-4 text-body-2 font-semibold text-slate-700 transition-colors has-checked:bg-baro-blue-50 has-checked:text-baro-blue-600 has-focus-visible:ring-2 has-focus-visible:ring-baro-blue">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="sr-only" />
      <Check aria-hidden className="hidden size-4 group-has-checked:block" />
      {label}
    </label>
  );
}

export function EmployerJobFormView({
  jobId,
  initial,
  needsRules = false,
}: {
  jobId?: string;
  initial: EmployerJobForm;
  /** 이용 규칙에 아직 동의하지 않은 기존 사장님이면 [필수] 동의 체크를 띄운다. */
  needsRules?: boolean;
}) {
  const [state, action, pending] = useActionState<JobFormState, FormData>(saveEmployerJobAction, {});
  const v = state.values ?? initial;
  /* 저장이 실패할 때마다 nonce 가 바뀌어 폼이 새로 그려지고, 입력값(defaultValue)이 다시 채워진다. */
  const [picked, setPicked] = useState<{ address: string; sido: string; sigungu: string } | null>(null);
  const place = picked ?? { address: v.address, sido: v.sido, sigungu: v.sigungu };
  const err = (k: keyof EmployerJobForm) =>
    state.errors?.[k] ? <p className="mt-1.5 text-body-3 font-semibold text-rose-600">{state.errors[k]}</p> : null;

  return (
    <form key={state.nonce ?? 0} action={action} className="space-y-4">
      {jobId && <input type="hidden" name="jobId" value={jobId} />}
      <input type="hidden" name="address" value={place.address} />
      <input type="hidden" name="sido" value={place.sido} />
      <input type="hidden" name="sigungu" value={place.sigungu} />

      <Section n={1} title="어떤 일인가요" hint="제목과 직종은 공고 목록에 그대로 보여요." delay={80}>
        <div><Label htmlFor="title">제목</Label>
          <Input id="title" name="title" defaultValue={v.title} maxLength={60} placeholder="예: 주간 요양보호사 구해요" />
          <Help>하는 일과 시간대를 넣으면 잘 보여요. 60자까지.</Help>{err("title")}</div>

        <div><Label htmlFor="categoryKey">직종</Label>
          <NativeSelect id="categoryKey" name="categoryKey" defaultValue={v.categoryKey}>
            {JOB_CATEGORY_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
            <option value="other">기타</option>
          </NativeSelect></div>

        <div><Label htmlFor="description">하는 일</Label>
          <Textarea id="description" name="description" defaultValue={v.description} rows={6} maxLength={3000} className="min-h-40"
            placeholder={"예: 어르신 식사 · 목욕 · 산책 도움\n하루 2~3분 담당, 차량 이동 없음"} />{err("description")}</div>
        <div><Label htmlFor="preferred">우대 사항 (선택)</Label>
          <Textarea id="preferred" name="preferred" defaultValue={v.preferred} rows={3} maxLength={1000} className="min-h-24" placeholder="예: 요양보호사 자격증, 인근 거주자" />{err("preferred")}</div>
      </Section>

      <Section n={2} title="어디서 · 언제 일하나요" delay={120}>
        <div><Label>근무지</Label>
          <button type="button" onClick={() => openPostcode((p) => setPicked(p))}
            className="mt-1 flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-3 text-left transition-colors hover:border-baro-blue">
            <MapPin aria-hidden className="size-5 shrink-0 text-baro-blue" />
            <span className={place.address ? "flex-1 text-body-1 font-semibold text-slate-900" : "flex-1 text-body-1 font-medium text-slate-500"}>
              {place.address || "눌러서 주소를 찾아 주세요"}
            </span>
            <span className="shrink-0 text-body-3 font-semibold text-baro-blue-600">{place.address ? "바꾸기" : "주소 검색"}</span>
          </button>{err("address")}
          {/* 상세 주소: 주소 검색으로 고른 도로명 뒤에 붙는 동 · 호수 · 층. 선택 칸이라 비워도 된다 */}
          {/* 주소를 다른 곳으로 다시 고르면(key 가 바뀌어) 예전 동 · 호수를 비운다 */}
          <Input key={place.address === v.address ? "same" : place.address} id="addressDetail" name="addressDetail" aria-label="상세 주소"
            defaultValue={place.address === v.address ? v.addressDetail : ""} maxLength={ADDRESS_DETAIL_MAX}
            placeholder="상세 주소 (선택) 예: 2층 201호" className="mt-2" />{err("addressDetail")}</div>

        <div><Label htmlFor="workType">근무 형태</Label>
          <NativeSelect id="workType" name="workType" defaultValue={v.workType}>
            {EMPLOYER_WORK_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </NativeSelect>{err("workType")}</div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div><Label htmlFor="workDays">근무 요일</Label>
            <Input id="workDays" name="workDays" defaultValue={v.workDays} placeholder="예: 월~금" />{err("workDays")}</div>
          <WorkHoursField defaultValue={v.workHours} error={err("workHours")} />
        </div>
      </Section>

      <Section n={3} title="급여는 얼마인가요" delay={160}>
        <SalaryField
          defaultType={v.salaryType}
          defaultAmount={state.salaryRaw ?? (Number.isFinite(v.salaryAmount) && v.salaryAmount ? String(v.salaryAmount) : "")}
          error={<>{err("salaryType")}{err("salaryAmount")}</>}
        />
      </Section>

      <Section n={4} title="지원은 이렇게 받아요" hint="공고를 올리면 새 지원자 알림이 함께 신청돼요. 사장님 인증 휴대폰의 카카오톡으로 가고, 카카오톡이 안 되면 문자로 가요." delay={200}>
        <div><p className="text-body-2 font-semibold text-slate-900">이런 분도 환영해요</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Toggle name="midlifeWelcome" label="중장년 환영" defaultChecked={v.midlifeWelcome} />
            <Toggle name="careerAny" label="경력 무관" defaultChecked={v.careerAny} />
          </div></div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div><Label htmlFor="deadline">마감일</Label>
            <Input id="deadline" name="deadline" type="date" defaultValue={v.deadline} />{err("deadline")}</div>
          <div><Label htmlFor="contactName">담당자 이름</Label>
            <Input id="contactName" name="contactName" defaultValue={v.contactName} maxLength={30} />
            <Help>비워 두면 대표자 이름으로 올라가요.</Help>{err("contactName")}</div>
        </div>
      </Section>

      <div className="mp-rise pt-2" style={{ ["--mp-d" as string]: "240ms" }}>
        <p className="mb-3 text-body-3 font-medium break-keep text-slate-600">
          공고에는 전화번호 · 카톡 같은 연락처를 적을 수 없어요(지원은 바로 지원으로 받아요). 확인이 필요한 글은 관리자 확인 뒤 게시돼요(보통 하루 안).
        </p>
        {(needsRules || state.needsRules) && (
          <div className="mb-3">
            <EmployerRulesCheck />
          </div>
        )}
        {state.error && <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-body-2 font-semibold text-rose-700">{state.error}</p>}
        {state.errors && Object.keys(state.errors).length > 0 && !state.error && (
          <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-body-2 font-semibold text-rose-700">빨간 글씨로 표시된 칸을 고쳐 주세요.</p>
        )}
        <Button type="submit" disabled={pending} className="h-14 w-full rounded-xl text-body-1 font-bold">
          {pending ? "저장하는 중…" : jobId ? "수정 저장하기" : "공고 올리기"}
        </Button>
      </div>
    </form>
  );
}

const TIPS = [
  "근무 요일 · 시간을 정확히 적으면 맞는 분이 지원해요.",
  "하는 일은 한 줄에 하나씩 적으면 읽기 쉬워요.",
  "‘중장년 환영’을 켜 두면 공고에 ‘중장년 추천’ 꼬리표가 붙어요.",
  "지원은 구직자가 바로취업에 쓴 이력서로 들어와요.",
];

/** 넓은 화면에서 폼 오른쪽에 붙는 쓰기 도움말. */
export function JobFormTips() {
  return (
    <aside className="mp-rise hidden lg:block" style={{ ["--mp-d" as string]: "160ms" }}>
      <div className="sticky top-24 rounded-card bg-white p-6">
        <p className="flex items-center gap-2 text-body-1 font-bold text-slate-900">
          <Lightbulb aria-hidden className="size-5 text-baro-blue" />
          이렇게 쓰면 좋아요
        </p>
        <ul className="mt-4 space-y-3">
          {TIPS.map((t) => (
            <li key={t} className="flex gap-2 text-body-3 font-medium break-keep text-slate-700">
              <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-baro-blue" />
              {t}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
