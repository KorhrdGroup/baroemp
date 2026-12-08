"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { JOB_CATEGORY_GROUPS } from "@/lib/jobs/job-category-groups";
import { EMPLOYER_SALARY_TYPES, EMPLOYER_WORK_TYPES, type EmployerJobForm } from "@/lib/employer/job-post";
import { saveEmployerJobAction, type JobFormState } from "./employer-actions";
import { openPostcode } from "./postcode";

export function EmployerJobFormView({ jobId, initial }: { jobId?: string; initial: EmployerJobForm }) {
  const [state, action, pending] = useActionState<JobFormState, FormData>(saveEmployerJobAction, {});
  const v = state.values ?? initial;
  /* 저장이 실패할 때마다 nonce 가 바뀌어 폼이 새로 그려지고, 입력값(defaultValue)이 다시 채워진다. */
  const [picked, setPicked] = useState<{ address: string; sido: string; sigungu: string } | null>(null);
  const place = picked ?? { address: v.address, sido: v.sido, sigungu: v.sigungu };
  const err = (k: keyof EmployerJobForm) =>
    state.errors?.[k] ? <p className="mt-1 text-body-3 font-semibold text-rose-600">{state.errors[k]}</p> : null;

  return (
    <form key={state.nonce ?? 0} action={action} className="space-y-6 rounded-card bg-white p-6">
      {jobId && <input type="hidden" name="jobId" value={jobId} />}
      <input type="hidden" name="address" value={place.address} />
      <input type="hidden" name="sido" value={place.sido} />
      <input type="hidden" name="sigungu" value={place.sigungu} />

      <div><Label htmlFor="title">제목</Label>
        <Input id="title" name="title" defaultValue={v.title} maxLength={60} placeholder="예: 주간 요양보호사 구해요" />{err("title")}</div>

      <div><Label htmlFor="categoryKey">직종</Label>
        <NativeSelect id="categoryKey" name="categoryKey" defaultValue={v.categoryKey}>
          {JOB_CATEGORY_GROUPS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
          <option value="other">기타</option>
        </NativeSelect></div>

      <div><Label>근무지</Label>
        <div className="mt-1 flex gap-2">
          <Input readOnly value={place.address} placeholder="주소 검색을 눌러 골라 주세요" className="flex-1" />
          <Button type="button" variant="outline" onClick={() => openPostcode((p) => setPicked(p))}>주소 검색</Button>
        </div>{err("address")}</div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div><Label htmlFor="workType">근무 형태</Label>
          <NativeSelect id="workType" name="workType" defaultValue={v.workType}>
            {EMPLOYER_WORK_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </NativeSelect>{err("workType")}</div>
        <div><Label htmlFor="salaryType">급여</Label>
          <div className="flex gap-2">
            <NativeSelect id="salaryType" name="salaryType" defaultValue={v.salaryType} className="w-28">
              {EMPLOYER_SALARY_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </NativeSelect>
            <Input name="salaryAmount" inputMode="numeric" defaultValue={state.salaryRaw ?? (Number.isFinite(v.salaryAmount) && v.salaryAmount ? v.salaryAmount : "")} placeholder="숫자만, 원 단위 (예: 12000)" />
          </div>{err("salaryType")}{err("salaryAmount")}</div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div><Label htmlFor="workDays">근무 요일</Label>
          <Input id="workDays" name="workDays" defaultValue={v.workDays} placeholder="예: 월~금" />{err("workDays")}</div>
        <div><Label htmlFor="workHours">근무 시간</Label>
          <Input id="workHours" name="workHours" defaultValue={v.workHours} placeholder="예: 09:00~13:00" />{err("workHours")}</div>
      </div>

      <div><Label htmlFor="description">하는 일</Label>
        <Textarea id="description" name="description" defaultValue={v.description} rows={6} maxLength={3000} />{err("description")}</div>
      <div><Label htmlFor="preferred">우대 사항 (선택)</Label>
        <Textarea id="preferred" name="preferred" defaultValue={v.preferred} rows={3} maxLength={1000} />{err("preferred")}</div>

      <div className="flex flex-wrap gap-5 text-body-2 font-medium text-slate-800">
        <label className="flex items-center gap-2"><input type="checkbox" name="midlifeWelcome" defaultChecked={v.midlifeWelcome} /> 중장년 환영</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="careerAny" defaultChecked={v.careerAny} /> 경력 무관</label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div><Label htmlFor="deadline">마감일</Label>
          <Input id="deadline" name="deadline" type="date" defaultValue={v.deadline} />{err("deadline")}</div>
        <div><Label htmlFor="contactName">담당자 이름</Label>
          <Input id="contactName" name="contactName" defaultValue={v.contactName} maxLength={30} />{err("contactName")}</div>
      </div>

      {state.error && <p role="alert" className="text-body-3 font-semibold text-rose-600">{state.error}</p>}
      <Button type="submit" disabled={pending} className="h-12 w-full rounded-xl text-body-1 font-semibold">
        {pending ? "저장하는 중…" : jobId ? "수정 저장하기" : "공고 올리기"}
      </Button>
    </form>
  );
}
