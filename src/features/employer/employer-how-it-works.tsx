import { FilePlus2, PhoneCall, Send, type LucideIcon } from "lucide-react";

/** 사장님 보드 흐름 세 걸음(보드에 공고가 없을 때 · 로그인 전 소개 화면). */
const HOW_IT_WORKS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: FilePlus2, title: "공고 올리기", body: "하는 일 · 급여 · 근무 시간을 적으면 일자리 찾기에 \"사장님 직접\"으로 바로 올라가요." },
  { icon: Send, title: "이력서로 지원 받기", body: "구직자가 이력서를 골라 바로 지원해요. 새 지원자가 오면 문자로 알려 드려요." },
  { icon: PhoneCall, title: "연락하고 결과 알리기", body: "이력서를 보고 전화한 뒤 연락함 · 합격 · 불합격을 눌러 주면 지원자에게도 보여요." },
];

export function EmployerHowItWorks({ title, delay }: { title: string; delay: number }) {
  return (
    <section aria-labelledby="employer-how" className="mp-rise" style={{ ["--mp-d" as string]: `${delay}ms` }}>
      <h2 id="employer-how" className="text-title-3 font-bold text-slate-900">
        {title}
      </h2>
      <ol className="mt-3.5 grid gap-3 sm:grid-cols-3">
        {HOW_IT_WORKS.map(({ icon: Icon, title: t, body }, i) => (
          <li key={t} className="rounded-card bg-white p-6">
            <span className="flex size-11 items-center justify-center rounded-full bg-baro-blue-50 text-baro-blue">
              <Icon aria-hidden className="size-5" />
            </span>
            <p className="mt-5 text-body-3 font-semibold text-baro-blue-600">{i + 1}단계</p>
            <p className="mt-0.5 text-body-1 font-bold text-slate-900">{t}</p>
            <p className="mt-1.5 text-body-2 font-medium break-keep text-slate-600">{body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
