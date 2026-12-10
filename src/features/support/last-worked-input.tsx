"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

/*
  쉰 기간 덧질문(지원금 찾기 "일을 쉰 기간이 있나요?" → 있어요, 웹 · 앱 공용).
  전에는 "몇 개월"을 숫자로 적게 했는데, 10년 전에 그만둔 사람은 개월 수를 셈해야 했다.
  기억하기 쉬운 "마지막으로 일한 때"(연도 · 월)를 고르면 여기서 개월 수로 바꿔 넘긴다.
  저장하는 값은 그대로 쉰 개월 수(careerBreakMonths)라 맞춤 계산 · 프로필은 바뀌지 않는다. 월은 몰라도 된다(연도만 고르면 그해 같은 달로 본다).
*/
const YEARS_BACK = 50;

/* 브라우저 기본 화살표는 칸 오른쪽 끝에 바짝 붙고 모양도 기기마다 달라, 지우고(appearance-none) 같은 자리에 우리 화살표를 그린다. */
const SELECT_CLASS =
  "h-13 w-full appearance-none rounded-xl border border-slate-300 bg-white pr-10 pl-4 text-body-1 font-semibold text-slate-900 focus:border-slate-500 focus:outline-none";

function SelectBox({ children, ...props }: React.ComponentProps<"select">) {
  return (
    <span className="relative block">
      <select {...props} className={SELECT_CLASS}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 size-5 -translate-y-1/2 text-slate-500" />
    </span>
  );
}

/** 개월 수 → "10년 2개월" */
function spanText(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m}개월`;
  return m === 0 ? `${y}년` : `${y}년 ${m}개월`;
}

export function LastWorkedInput({
  months,
  onChange,
}: {
  /** 지금 답(쉰 개월 수). 미리 채워진 값이면 그만큼 거슬러 올라간 연 · 월을 골라 둔다 */
  months?: number;
  onChange: (months: number | undefined) => void;
}) {
  const [now] = useState(() => new Date());
  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth() + 1;

  const [picked, setPicked] = useState<{ year?: number; month?: number }>(() => {
    if (!months || months <= 0) return {};
    const total = thisYear * 12 + (thisMonth - 1) - months;
    return { year: Math.floor(total / 12), month: (total % 12) + 1 };
  });

  const update = (next: { year?: number; month?: number }) => {
    setPicked(next);
    if (!next.year) {
      onChange(undefined);
      return;
    }
    const diff = (thisYear - next.year) * 12 + (next.month ? thisMonth - next.month : 0);
    // 아직 오지 않은 달을 골랐거나 이번 달이면 "쉰 지 얼마 안 됨"으로 한 달로 둔다
    onChange(Math.max(diff, 1));
  };

  const years = Array.from({ length: YEARS_BACK + 1 }, (_, k) => thisYear - k);

  return (
    <div className="text-left">
      <p className="text-body-2 font-medium text-slate-700">마지막으로 일한 때 (선택)</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <SelectBox
          aria-label="마지막으로 일한 연도"
          value={picked.year ?? ""}
          onChange={(e) => update({ ...picked, year: e.target.value ? Number(e.target.value) : undefined })}
        >
          <option value="">연도</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}년
            </option>
          ))}
        </SelectBox>
        <SelectBox
          aria-label="마지막으로 일한 월"
          value={picked.month ?? ""}
          onChange={(e) => update({ ...picked, month: e.target.value ? Number(e.target.value) : undefined })}
        >
          <option value="">월</option>
          {Array.from({ length: 12 }, (_, k) => k + 1).map((m) => (
            <option key={m} value={m}>
              {m}월
            </option>
          ))}
        </SelectBox>
      </div>
      <p className="mt-2 text-body-3 break-keep text-slate-600">
        {months && months > 0 ? `약 ${spanText(months)} 쉬신 것으로 계산할게요.` : "대략이어도 괜찮아요. 월은 몰라도 돼요."}
      </p>
    </div>
  );
}
