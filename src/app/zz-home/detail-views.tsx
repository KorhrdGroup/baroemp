import Link from "next/link";
import { Briefcase, CalendarDays, Check, ChevronRight, Clock, Coins, ExternalLink, Hourglass, MapPin, Minus } from "lucide-react";
import { labelCareerRequirement } from "@/lib/labels";
import type { Job } from "@/types";
import { categoryLabel, LICENSE_OF } from "./categories";
import { type Row, WISH } from "./data";
import { ApplyBar, BackButton, FadeHeader } from "./detail";
import { Distance } from "./guest";
import { RememberView } from "./toast";
import { StaticMap, WorkMap } from "./map";
import { ageText, CategoryIcon, workTime } from "./parts";

/*
  시안 전용 공고 상세 세 가지. 내용(급여 · 요일 · 시간 · 일하는 곳 · 모집 요강 · 상세 설명)은 같고 생김새만 시안을 따른다.
  A = 지금 바로취업 상세를 다듬은 것(흰 바탕, 표), B = 회색 바탕에 흰 카드를 쌓기, C = 당근처럼 글 한 편(그림 · 올린 곳 · 본문).
*/
type Props = { v: string; job: Job; row: Row };

const where = (job: Job, row: Row) => job.address || row.place || row.district;
const tagsOf = (row: Row) => [row.workType, row.category ? categoryLabel(row.category) : "", row.isPublic ? "공공 일자리" : "", row.beginner ? "경력 무관" : ""].filter(Boolean);
const deadlineOf = (job: Job, row: Row) => (job.applyDeadline ? `${job.applyDeadline.slice(0, 10)} (${row.deadline})` : "상시 채용");
/** 값이 없으면 라벨 함수가 "-" 를 돌려준다. 화면에는 빈칸으로. */
const careerOf = (job: Job) => (labelCareerRequirement(job.careerRequirement).replace(/^-$/, ""));
const shell = "zz-detail mx-auto min-h-dvh max-w-xl pt-[env(safe-area-inset-top)]";

function Bar({ v, job, row }: Props) {
  // 확정안은 B 단추 줄을 쓰되 찜은 별로(12/7)
  return <ApplyBar v={v === "final" ? "b" : v} star={v === "final"} jobId={job.id} sourceUrl={job.sourceUrl} source={row.source} salaryType={row.salaryType} salary={row.salary} />;
}

function Description({ job, className }: { job: Job; className?: string }) {
  return (
    <div className={className}>
      {job.description && <p className="text-body-2 break-keep whitespace-pre-line text-slate-800">{job.description}</p>}
      {job.qualificationRequirements && <p className="mt-4 text-body-3 break-keep whitespace-pre-line text-slate-600">필요 자격: {job.qualificationRequirements}</p>}
    </div>
  );
}

function Terms({ rows }: { rows: { label: string; value?: string }[] }) {
  return (
    <dl className="divide-y divide-border">
      {rows
        .filter((t) => t.value)
        .map((t) => (
          <div key={t.label} className="flex gap-4 py-3.5">
            <dt className="w-20 shrink-0 text-body-2 text-slate-600">{t.label}</dt>
            <dd className="min-w-0 text-body-2 font-medium break-keep text-slate-900">{t.value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** A. 목록의 공고 한 줄을 그대로 키운 머리(제목 → 회사 → 거리 → 급여 → 시간 → 꼬리표), 그 아래 모집 요강 표 하나. */
export function DetailA({ v, job, row }: Props) {
  const time = workTime(row);
  return (
    <div className={`${shell} bg-white`}>
      <header className="sticky top-0 z-30 flex h-14 items-center border-b border-border bg-white pr-5 pl-2">
        <BackButton fallback={`/zz-home/${v}/jobs`} label="일자리 찾기" />
      </header>
      <section className="px-5 pt-6 pb-7">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{row.title}</h1>
        <p className="mt-2 text-body-2 text-slate-600">{row.company}</p>
        <p className="mt-0.5 text-body-2 text-slate-600">
          <span className="font-medium text-slate-800">집에서 약 {row.km}km</span> · {row.place || row.district}
        </p>
        <p className="mt-4 flex items-baseline gap-1.5">
          <span className="text-body-1 text-slate-600">{row.salaryType}</span>
          <span className="text-title-2 font-bold text-slate-900">{row.salary}</span>
        </p>
        {time && <p className="mt-1 text-body-1 text-slate-700">{time}</p>}
        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-body-3">
          {tagsOf(row).map((t) => (
            <span key={t} className="rounded-md bg-baro-field px-2 py-1 font-medium text-slate-700">
              {t}
            </span>
          ))}
          <span className={row.urgent ? "font-semibold text-baro-danger" : "text-slate-600"}>{row.deadline}</span>
          <span className="text-slate-500">· {row.source}</span>
        </p>
      </section>
      <WishCheck row={row} />
      <section className="border-t-8 border-slate-100 px-5 pt-7 pb-6">
        <h2 className="text-title-3 font-semibold text-slate-900">모집 요강</h2>
        <div className="mt-2">
          <Terms
            rows={[
              { label: "급여", value: `${row.salaryType} ${row.salary}`.trim() },
              { label: "근무 요일", value: row.days },
              { label: "근무 시간", value: row.hours || job.workHours },
              { label: "근무지", value: where(job, row) },
              { label: "고용 형태", value: row.workType },
              { label: "경력", value: careerOf(job) },
              { label: "학력", value: job.educationRequirement },
              { label: "마감일", value: deadlineOf(job, row) },
            ]}
          />
        </div>
      </section>
      {(job.description || job.qualificationRequirements) && (
        <section className="border-t-8 border-slate-100 px-5 pt-7 pb-8">
          <h2 className="text-title-3 font-semibold text-slate-900">상세 설명</h2>
          <Description job={job} className="mt-3" />
        </section>
      )}
      <Bar v={v} job={job} row={row} />
    </div>
  );
}

/** 실제 사이트가 국가자격 준비로 보내는 곳(job-detail-view 의 QUALIFICATION_PREP_URL). */
const LICENSE_PREP_URL = "https://www.hancyber.co.kr/main/main.asp";

/**
 * A 상세: 모집 요강 표 위에서 "따져 보고 고르게" 돕는다. 희망 조건과 맞는 것 · 다른 것을 나란히 적고,
 * 자격이 있어야 하는 일이면 자격 준비와 교육비 지원금으로 잇는다. 다른 것은 잘못이 아니라 회색 줄표로만.
 * 시안 상세는 회원 화면으로 본다(처음 온 사람 표시를 받지 않는다).
 */
function WishCheck({ row }: { row: Row }) {
  const license = row.category ? LICENSE_OF[row.category] : undefined;
  const wishJob = categoryLabel(WISH.category);
  const items = [
    { label: "지역", ok: row.district === WISH.district, text: row.district === WISH.district ? `${row.district}, 희망 지역이에요` : `${row.district || "다른 곳"}, 희망 지역(${WISH.district})과 달라요` },
    { label: "직종", ok: row.category === WISH.category, text: row.category === WISH.category ? `${wishJob}, 희망 직종이에요` : `${row.category ? categoryLabel(row.category) : "기타"}, 희망 직종(${wishJob})과 달라요` },
    { label: "거리", ok: row.km <= WISH.km, text: `집에서 약 ${row.km}km, ${row.km <= WISH.km ? `${WISH.km}km 안이에요` : `${WISH.km}km보다 멀어요`}` },
  ];
  return (
    <section className="border-t-8 border-slate-100 px-5 pt-7 pb-6">
      <h2 className="text-title-3 font-semibold text-slate-900">희망 조건과 맞춰 보기</h2>
      <p className="mt-1 text-body-3 text-slate-600">
        맞는 것 {items.filter((i) => i.ok).length}개 · 다른 것 {items.filter((i) => !i.ok).length}개
      </p>
      <ul className="mt-3 divide-y divide-border">
        {items.map((i) => (
          <li key={i.label} className="flex gap-4 py-3.5">
            <span className="w-12 shrink-0 text-body-2 text-slate-600">{i.label}</span>
            {i.ok ? <Check className="mt-0.5 size-5 shrink-0 text-emerald-600" strokeWidth={2.6} aria-label="맞아요" /> : <Minus className="mt-0.5 size-5 shrink-0 text-slate-400" strokeWidth={2.6} aria-label="달라요" />}
            <span className="min-w-0 text-body-2 font-medium break-keep text-slate-900">{i.text}</span>
          </li>
        ))}
      </ul>
      {license && (
        <div className="mt-3 rounded-card bg-baro-field p-5">
          <p className="text-body-1 font-semibold break-keep text-slate-900">{license} 자격이 있어야 하는 일이에요</p>
          <p className="mt-1 text-body-2 break-keep text-slate-700">자격이 없다면 교육을 받고 시험을 봐서 딸 수 있어요.</p>
          <a href={LICENSE_PREP_URL} target="_blank" rel="noopener noreferrer" className="mt-3 flex min-h-12 items-center justify-between gap-2 border-t border-slate-200 text-body-2 font-medium text-slate-800">
            {license} 자격 준비하기
            <ExternalLink className="size-4 shrink-0 text-slate-500" aria-hidden />
          </a>
          <Link href="/support" className="flex min-h-12 items-center justify-between gap-2 border-t border-slate-200 py-3 text-body-2 font-medium text-slate-800">
            <span>
              <span className="block">국민내일배움카드로 교육비 지원</span>
              <span className="mt-0.5 block text-body-3 text-slate-600">최대 500만원</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-slate-500" aria-hidden />
          </Link>
        </div>
      )}
    </section>
  );
}

/** B. 회색 바탕에 흰 카드: 공고 머리 · 근무 조건(그림 줄) · 모집 요강 · 상세 설명. */
export function DetailB({ v, job, row }: Props) {
  const facts = [
    { icon: Coins, label: "급여", value: `${row.salaryType} ${row.salary}`.trim() },
    { icon: CalendarDays, label: "근무 요일", value: row.days },
    { icon: Clock, label: "근무 시간", value: row.hours || job.workHours || "" },
    { icon: MapPin, label: "일하는 곳", value: <Distance km={row.km} guest={where(job, row)} then={` · ${where(job, row)}`} /> },
  ].filter((f) => f.value);
  const card = "rounded-card bg-white p-6";
  return (
    <div className={`${shell} bg-baro-field zz-tight`}>
      {/* 본 공고를 남겨, 홈 "이번 주 미션"의 공고 보기를 올린다 */}
      <RememberView id={job.id} />
      <header className="sticky top-0 z-30 flex h-14 items-center bg-baro-field pr-5 pl-2">
        <BackButton fallback={`/zz-home/${v}/jobs`} />
      </header>
      <div className="space-y-4 px-5 pt-2 pb-8">
        <section className={card}>
          <p className="text-body-2 text-slate-600">
            {row.company} · <span className="font-medium text-slate-800"><Distance km={row.km} guest={row.district} /></span>
          </p>
          <h1 className="mt-1.5 text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{row.title}</h1>
          {/* 마감(D-4 · 상시채용)도 꼬리표로 첫 화면에. 7일 안이면 목록 카드처럼 빨갛게(12/3) */}
          <p className="mt-3 flex flex-wrap gap-1.5">
            {tagsOf(row).map((t) => (
              <span key={t} className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
                {t}
              </span>
            ))}
            <span className={`rounded-md bg-baro-field px-2 py-1 text-body-3 ${row.urgent ? "font-semibold text-baro-danger" : "font-medium text-slate-700"}`}>{row.deadline}</span>
          </p>
        </section>
        <section className={card}>
          <h2 className="text-title-3 font-semibold text-slate-900">근무 조건</h2>
          <ul className="mt-4 space-y-4">
            {facts.map(({ icon: Icon, label, value }) => (
              <li key={label} className="flex gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-baro-field">
                  <Icon className="size-5 text-slate-600" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-body-3 text-slate-600">{label}</span>
                  <span className="block text-body-1 font-medium break-keep text-slate-900">{value}</span>
                </span>
              </li>
            ))}
          </ul>
          {v === "final" && <WorkMap lat={row.lat} lng={row.lng} category={row.category} className="mt-4 h-40 rounded-2xl" />}
        </section>
        <section className={card}>
          <h2 className="text-title-3 font-semibold text-slate-900">모집 요강</h2>
          <div className="mt-2">
            <Terms
              rows={[
                { label: "고용 형태", value: row.workType },
                { label: "경력", value: careerOf(job) },
                { label: "학력", value: job.educationRequirement },
                { label: "마감일", value: deadlineOf(job, row) },
                { label: "공고 출처", value: row.source },
              ]}
            />
          </div>
        </section>
        {(job.description || job.qualificationRequirements) && (
          <section className={card}>
            <h2 className="text-title-3 font-semibold text-slate-900">상세 설명</h2>
            <Description job={job} className="mt-3" />
          </section>
        )}
      </div>
      <Bar v={v} job={job} row={row} />
    </div>
  );
}

/**
 * C. 당근 알바 글 모양: 그림 위에 떠 있는 머리(내려가면 하얘짐) → 올린 곳(회사 · 동네 · 거리, 이 회사 공고 수) →
 * 제목 · 직종 · 언제 → 큰 급여 → 조건 그림 줄 → 하는 일 → 일하는 곳(작은 지도 · 집에서 거리) → 근처 다른 공고 두 줄 칸.
 * 아래 줄은 하트 | 급여 | 지원하기. 조회 · 관심 수 같은 숫자는 없는 값이라 넣지 않았다.
 */
export function DetailC({ v, job, row, near = [], sameCompany = 0 }: Props & { near?: Row[]; sameCompany?: number }) {
  const facts = [
    { icon: CalendarDays, label: "근무 요일", value: row.days },
    { icon: Clock, label: "근무 시간", value: row.hours || job.workHours },
    { icon: Briefcase, label: "고용 형태", value: [row.workType, careerOf(job)].filter(Boolean).join(" · ") },
    { icon: Hourglass, label: "마감", value: job.applyDeadline ? `${Number(job.applyDeadline.slice(5, 7))}월 ${Number(job.applyDeadline.slice(8, 10))}일까지 (${row.deadline})` : "상시 채용" },
  ].filter((f) => f.value);
  const initial = row.company.replace(/^\(.*?\)|^주식회사\s*|^㈜/, "").trim().slice(0, 1);
  return (
    <div className={`${shell} bg-white`}>
      {/* 본 공고를 남겨, 홈 피드에 "최근 본 공고와 비슷해요"를 띄운다 */}
      <RememberView id={job.id} />
      <FadeHeader fallback={`/zz-home/${v}/jobs`} home={`/zz-home/${v}`} title={row.title} after={200} />
      {/* 사진이 없어 그림 칸은 낮게(전 4:3 약 290px → 176px, 첫 화면에 급여 · 마감까지 보이게, 12/3). 위 56px 은 떠 있는 머리 자리 */}
      <div className="flex h-44 w-full items-center justify-center bg-baro-field pt-12">
        <CategoryIcon id={row.category} className="size-20" />
      </div>

      <section className="flex items-center gap-3 border-b border-border px-5 py-4">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-baro-field text-body-1 font-semibold text-slate-700">{initial}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body-1 font-semibold text-slate-900">{row.company}</span>
          <span className="block truncate text-body-2 text-slate-600">
            {row.place || row.district} · 약 {row.km}km
          </span>
        </span>
        {sameCompany > 1 && <span className="shrink-0 text-body-3 font-medium text-slate-600">공고 {sameCompany}개</span>}
      </section>

      <section className="px-5 pt-6">
        <h1 className="text-title-2 font-bold tracking-[-0.02em] break-keep text-slate-900">{row.title}</h1>
        <p className="mt-1.5 text-body-2 text-slate-600">{[row.category ? categoryLabel(row.category) : "", row.isPublic ? "공공 일자리" : "", ageText(row.age)].filter(Boolean).join(" · ")}</p>
        <p className="mt-4 flex items-baseline gap-1.5">
          <span className="text-body-1 text-slate-600">{row.salaryType}</span>
          <span className="text-title-2 font-bold text-slate-900">{row.salary}</span>
        </p>
        {facts.length > 0 && (
          <ul className="mt-5 space-y-3.5 rounded-2xl bg-baro-field px-4 py-4">
            {facts.map(({ icon: Icon, label, value }) => (
              <li key={label} className="flex items-start gap-3">
                <Icon className="mt-0.5 size-5 shrink-0 text-slate-500" aria-hidden />
                <span className="w-18 shrink-0 text-body-2 text-slate-600">{label}</span>
                <span className="min-w-0 text-body-2 font-medium break-keep text-slate-900">{value}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(job.description || job.qualificationRequirements) && (
        <section className="px-5 pt-8">
          <h2 className="text-title-3 font-semibold text-slate-900">하는 일</h2>
          <Description job={job} className="mt-3" />
        </section>
      )}

      <section className="px-5 pt-8">
        <h2 className="text-title-3 font-semibold text-slate-900">일하는 곳</h2>
        <p className="mt-2 text-body-2 break-keep text-slate-700">{where(job, row)}</p>
        <StaticMap lat={row.lat} lng={row.lng} showHome category={row.category} className="mt-3 h-40 rounded-2xl" />
        <p className="mt-2 text-body-2 font-medium text-slate-800">집에서 약 {row.km}km</p>
      </section>

      <p className="px-5 pt-6 pb-8 text-body-3 text-slate-500">{[job.educationRequirement, `${row.source} 공고`].filter(Boolean).join(" · ")}</p>

      {near.length > 0 && (
        <section className="border-t-8 border-slate-100 px-5 pt-7 pb-8">
          <h2 className="text-title-3 font-semibold text-slate-900">근처 다른 공고</h2>
          <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6">
            {near.map((r) => (
              <li key={r.id}>
                <Link href={`/zz-home/${v}/jobs/${r.id}`} className="block">
                  <span className="flex aspect-[4/3] items-center justify-center rounded-xl bg-baro-field">
                    <CategoryIcon id={r.category} className="size-12" />
                  </span>
                  <span className="mt-2 line-clamp-2 text-body-2 leading-[1.4] font-semibold break-keep text-slate-900">{r.title}</span>
                  <span className="mt-1 block truncate text-body-3 text-slate-600">
                    {r.place || r.district} · 약 {r.km}km
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-body-2 leading-[1.4] font-semibold break-keep text-slate-900">
                    {r.salaryType} {r.salary}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Bar v={v} job={job} row={row} />
    </div>
  );
}
