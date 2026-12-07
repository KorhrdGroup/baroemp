import Link from "next/link";
import { Briefcase, CalendarDays, Check, Clock, Coins, createLucideIcon, FileEdit, Heart, Home, Star, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { categoryLabel, LICENSE_OF, zzUrl } from "./categories";
import type { Row } from "./data";
import { SheetFrame } from "./motion";
import { Distance } from "./guest";
import { SaveStar, toggleSave, useSaved } from "./toast";

const TABS = [
  { label: "홈", href: "", icon: Home },
  { label: "일자리", href: "", icon: Briefcase },
  { label: "지원금", href: "/support", icon: Coins },
  { label: "이력서", href: "/resume", icon: FileEdit },
  { label: "마이", href: "/mypage", icon: User },
];

/** 맨 위로(움직임 줄이기 설정이면 바로). */
export const scrollToTop = () => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

/**
 * 지금 앱 아래 탭과 같은 모양. "홈"과 "일자리"는 시안 안에 머문다.
 * 보고 있는 탭을 다시 누르면 내려가 있을 땐 맨 위로(당근 · 인스타처럼), 맨 위에선 원래대로 그 탭 첫 화면으로(12/3).
 */
export function TabBar({ v, isNew, current = "홈" }: { v: string; isNew: boolean; current?: string }) {
  const inside: Record<string, string> = { 홈: zzUrl(v, isNew), 일자리: zzUrl(v, isNew, {}) };
  return (
    <>
      <div aria-hidden className="h-[calc(4.5rem+env(safe-area-inset-bottom))] shrink-0" />
      <nav aria-label="주요 메뉴" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto flex max-w-xl">
          {TABS.map(({ label, href, icon: Icon }) => {
            const on = label === current;
            return (
              <li key={label} className="flex-1">
                <Link
                  href={inside[label] ?? href}
                  aria-current={on ? "page" : undefined}
                  onClick={
                    on
                      ? (e) => {
                          if (window.scrollY <= 0) return;
                          e.preventDefault();
                          scrollToTop();
                        }
                      : undefined
                  }
                  className={cn("flex h-[4.5rem] flex-col items-center justify-center gap-1 text-body-3", on ? "font-semibold text-baro-blue" : "font-medium text-slate-600")}
                >
                  <Icon className="size-6" strokeWidth={on ? 2.2 : 1.8} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

/*
  시안의 파랑 쓰는 기준: ① 화면마다 가장 중요한 단추 ② 지금 고른 것 ③ 그림 속 한 점. 나머지 글자 · 면은 무채색.
  직종 그림도 먹색 + 옅은 회색에 파랑은 그림마다 한 군데만.
*/
const INK = "#4A515E";
const SOFT = "#CED3DA";
const POINT = "#2469FF";

const CATEGORY_ART: Record<string, React.ReactNode> = {
  care_worker: (
    <>
      <path d="M12 14.5s-5.5-3.1-5.5-7a3 3 0 0 1 5.5-1.7 3 3 0 0 1 5.5 1.7c0 3.9-5.5 7-5.5 7z" fill={POINT} />
      <path d="M2.5 17c2.4 0 4 2.5 6.5 2.5h5.5c1.4 0 1.4-2.2 0-2.2H11" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  cook: (
    <>
      <path d="M9 2.5c-1 1.2 1 2.3 0 3.5M13 2.5c-1 1.2 1 2.3 0 3.5" stroke={POINT} strokeWidth="1.8" strokeLinecap="round" />
      <rect x="4" y="8" width="16" height="3" rx="1.5" fill={SOFT} />
      <path d="M5 11h14v6.5a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 5 17.5z" fill={INK} />
      <path d="M2 13h3M19 13h3" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  facility_cleaning: (
    <>
      <path d="M12 2.5v9" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M7 13.5h10l2 8H5z" fill={SOFT} />
      <path d="M9.5 16.5v3M12 16.5v3M14.5 16.5v3" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
      <rect x="7" y="11" width="10" height="3.2" rx="1.2" fill={POINT} />
    </>
  ),
  security: (
    <>
      <path d="M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z" fill={SOFT} />
      <path d="M8.5 12l2.5 2.5 4.5-5" stroke={POINT} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  logistics_driver: (
    <>
      <rect x="1.5" y="6" width="12" height="11" rx="1.8" fill={INK} />
      <path d="M13.5 9.5h4.3l4.2 4V17h-8.5z" fill={POINT} />
      <circle cx="6.5" cy="18" r="2.6" fill="#222222" />
      <circle cx="17.5" cy="18" r="2.6" fill="#222222" />
    </>
  ),
  nurse_assistant: (
    <>
      <rect x="2.5" y="4" width="19" height="17" rx="4" fill={SOFT} />
      <path d="M12 8v9M7.5 12.5h9" stroke={POINT} strokeWidth="3.4" strokeLinecap="round" />
    </>
  ),
  office_admin: (
    <>
      <rect x="2.5" y="4" width="19" height="13" rx="2.2" fill={INK} />
      <rect x="5" y="6.5" width="14" height="8" rx="1" fill={SOFT} />
      <path d="M12 17v3M8 20.5h8" stroke={POINT} strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  all: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="2" fill={INK} />
      <rect x="13" y="3" width="8" height="8" rx="2" fill={SOFT} />
      <rect x="3" y="13" width="8" height="8" rx="2" fill={SOFT} />
      <rect x="13" y="13" width="8" height="8" rx="2" fill={POINT} />
    </>
  ),
  // 확정안 지도의 장소 그림(12/7, places.ts). 직종 그림과 같은 먹색 · 옅은 회색에 파랑 한 군데
  "place:center": (
    <>
      <path d="M2.5 9.5L12 4l9.5 5.5z" fill={INK} />
      <rect x="4.5" y="9.5" width="15" height="11" rx="1" fill={SOFT} />
      <path d="M8 12.5v4.5M16 12.5v4.5" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <rect x="10.2" y="14" width="3.6" height="6.5" rx="1" fill={POINT} />
    </>
  ),
  "place:saeil": (
    <>
      <circle cx="10" cy="7.5" r="3.5" fill={INK} />
      <path d="M3.5 20.5a6.5 6.5 0 0 1 13 0z" fill={SOFT} />
      <path d="M18.5 3.5v5M16 6h5" stroke={POINT} strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  "place:training": (
    <>
      <path d="M2.5 5.5c3-1 6.5-.8 9.5 1.2v13.3c-3-2-6.5-2.2-9.5-1.2z" fill={SOFT} />
      <path d="M21.5 5.5c-3-1-6.5-.8-9.5 1.2v13.3c3-2 6.5-2.2 9.5-1.2z" fill={INK} />
      <path d="M15.5 6v5.5l1.75-1.2L19 11.5V5.4z" fill={POINT} />
    </>
  ),
  "place:exam": (
    <>
      <rect x="3.5" y="2.5" width="13" height="19" rx="2" fill={SOFT} />
      <path d="M7 7.5h6M7 11h6M7 14.5h3" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M19.3 8.7l1.9 1.9-7 7-2.7.8.8-2.7z" fill={POINT} />
    </>
  ),
  "place:senior": (
    <>
      <circle cx="8" cy="7" r="3" fill={INK} />
      <circle cx="16.5" cy="8.5" r="2.6" fill={INK} />
      <path d="M2 20a6 6 0 0 1 12 0z" fill={SOFT} />
      <path d="M12 20a4.5 4.5 0 0 1 9 0z" fill={POINT} />
    </>
  ),
  "place:welfare": (
    <>
      <path d="M5 10.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9.5L12 5z" fill={SOFT} />
      <path d="M2.5 11L12 3.5l9.5 7.5" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 18.5s-3.5-2-3.5-4.4a1.9 1.9 0 0 1 3.5-1 1.9 1.9 0 0 1 3.5 1c0 2.4-3.5 4.4-3.5 4.4z" fill={POINT} />
    </>
  ),
  "place:office": (
    <>
      <rect x="4" y="9" width="16" height="12" rx="1.2" fill={SOFT} />
      <path d="M7.5 12.5v5M12 12.5v5M16.5 12.5v5M2.5 21h19" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      <path d="M12 9V2.8" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12.3 2.8h5l-1.3 1.6 1.3 1.6h-5z" fill={POINT} />
    </>
  ),
  // 위 직종에 들지 않는 공고: 서류 가방
  etc: (
    <>
      <path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7" stroke={INK} strokeWidth="2" />
      <rect x="3" y="7" width="18" height="13" rx="2.5" fill={SOFT} />
      <path d="M3 9.5A2.5 2.5 0 0 1 5.5 7h13A2.5 2.5 0 0 1 21 9.5V13H3z" fill={INK} />
      <rect x="10" y="11" width="4" height="4" rx="1" fill={POINT} />
    </>
  ),
};

export function CategoryIcon({ id, className }: { id: string | null; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={cn("size-7", className)}>
      {CATEGORY_ART[id ?? "etc"] ?? CATEGORY_ART.etc}
    </svg>
  );
}

/** 공고에서 읽은 근무 요일 · 시간. 둘 다 없으면 빈 문자열. */
export const workTime = (job: Row) => [job.days, job.hours].filter(Boolean).join(" · ");
export const ageText = (age: number) => (age <= 0 ? "오늘" : age === 1 ? "어제" : `${age}일 전`);

/**
 * A 안의 공고 한 줄: 지금 일자리 찾기 카드를 다듬은 것. 근무시간 · 출처를 더했다.
 * brief = 홈에서 쓰는 가벼운 줄(12/2 글자 줄이기): 거리 뒤 도로명과 출처(고용24)를 뺀다. 목록에서는 그대로 보인다.
 */
export function JobItem({ job, brief = false, v = "a" }: { job: Row; brief?: boolean; v?: string }) {
  const time = workTime(job);
  return (
    <li className="relative">
      {/* 묶음 넷(제목 / 회사 · 거리 / 급여 · 근무시간 · 마감 / 꼬리표)을 같은 간격(8px)으로(12/2 간격 다듬기) */}
      <Link href={`/zz-home/${v}/jobs/${job.id}`} className="block py-5 pr-12">
        <p className="line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{job.title}</p>
        <p className="mt-2 flex min-w-0 gap-1 text-body-2 whitespace-nowrap text-slate-600">
          <span className="truncate">{job.company}</span>
          <span className="shrink-0">
            · <span className="font-medium text-slate-800"><Distance km={job.km} guest={job.district} /></span>
          </span>
          {!brief && <span className="truncate">· {job.place || job.district}</span>}
        </p>
        <p className="mt-2 flex items-baseline gap-1.5">
          <span className="shrink-0 text-body-2 text-slate-600">{job.salaryType}</span>
          <span className="truncate text-body-1 font-semibold text-slate-900">{job.salary}</span>
        </p>
        {/* 마감은 근무 요일 · 시간 줄 끝에(12/3). 급여 줄 오른쪽 끝에 혼자 떠 있어 눈이 오갔다. 7일 안이면 마감만 빨강 */}
        <p className="mt-0.5 text-body-2 font-medium text-slate-700">
          {time && `${time} · `}
          <span className={cn(job.urgent && "font-semibold text-baro-danger")}>{job.deadline}</span>
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-body-3">
          {job.beginner && <span className="rounded-md bg-baro-field px-2 py-1 font-medium text-slate-700">경력 무관</span>}
          {job.workType && <span className="rounded-md bg-baro-field px-2 py-1 font-medium text-slate-700">{job.workType}</span>}
          {job.isPublic && <span className="rounded-md bg-baro-field px-2 py-1 font-medium text-slate-700">공공 일자리</span>}
          {job.category && LICENSE_OF[job.category] && <span className="rounded-md bg-baro-field px-2 py-1 font-medium text-slate-700">{LICENSE_OF[job.category]} 자격 필요</span>}
          {!brief && <span className="text-slate-500">{job.source}</span>}
        </p>
      </Link>
      <SaveStar jobId={job.id} className="absolute top-2.5 -right-1.5" />
    </li>
  );
}

/** 원화(₩)가 새겨진 동전: 사이트 일자리 카드(src/features/jobs/job-card.tsx)의 그림을 그대로 옮김(12/2). 거기서는 내보내지 않아 시안에 따로 둔다. */
const WonCoin = createLucideIcon("won-coin", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "coin" }],
  ["path", { d: "M7 8.5l2.5 7 2.5-5.5 2.5 5.5 2.5-7", key: "w" }],
  ["path", { d: "M6.5 12h11", key: "bar" }],
]);

/** B 안의 공고 카드: 회사 · 동네 위에, 제목, 꼬리표, 급여 · 요일 · 시간을 그림과 한 줄씩. 아래에 찜하기 · 자세히 보기 단추 둘. */
export function JobCard({ job, v = "b" }: { job: Row; v?: string }) {
  const tags = [job.workType, job.category ? categoryLabel(job.category) : "", job.isPublic ? "공공 일자리" : "", job.beginner ? "경력 무관" : ""].filter(Boolean);
  return (
    <article className="rounded-card border border-border bg-white p-6">
      <p className="truncate text-body-2 text-slate-600">
        {job.company} · <span className="font-medium text-slate-800"><Distance km={job.km} guest={job.district} /></span>
      </p>
      <h3 className="mt-1.5 line-clamp-2 text-body-1 leading-[1.4] font-semibold break-keep text-slate-900">{job.title}</h3>
      <p className="mt-3 flex flex-wrap gap-1.5">
        {tags.map((t) => (
          <span key={t} className="rounded-md bg-baro-field px-2 py-1 text-body-3 font-medium text-slate-700">
            {t}
          </span>
        ))}
      </p>
      <ul className="mt-4 space-y-2 text-body-1">
        <li className="flex items-center gap-2">
          <WonCoin className="size-5 shrink-0 text-slate-500" aria-hidden />
          <span className="text-slate-600">{job.salaryType}</span>
          <span className="truncate font-semibold text-slate-900">{job.salary}</span>
        </li>
        {/* 근무 요일이 없는 공고도 마감은 늘 보인다(12/3) */}
        <li className="flex items-center gap-2 text-slate-800">
          <CalendarDays className="size-5 shrink-0 text-slate-500" aria-hidden />
          {/* 마감 7일 안이면 빨강(A 공고 줄과 같은 기준, 12/2) */}
          {job.days && `${job.days} · `}
          <span className={cn(job.urgent && "font-semibold text-baro-danger")}>{job.deadline}</span>
        </li>
        {job.hours && (
          <li className="flex items-center gap-2 text-slate-800">
            <Clock className="size-5 shrink-0 text-slate-500" aria-hidden />
            {job.hours}
          </li>
        )}
      </ul>
      <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
        <SaveButton jobId={job.id} star={v === "final"} />
        <Link href={`/zz-home/${v}/jobs/${job.id}`} className="flex h-13 items-center justify-center rounded-xl bg-slate-100 text-body-1 font-semibold text-slate-900">
          자세히 보기
        </Link>
      </div>
    </article>
  );
}

/** 저장 단추(글자 있는 것). 시안용 찜: 처음 저장하면 포인트 알림. 실제 찜 저장은 하지 않는다. star = 확정안(12/7: 찜은 웹사이트처럼 별로 통일) */
function SaveButton({ jobId, star = false }: { jobId: string; star?: boolean }) {
  const Icon = star ? Star : Heart;
  const on = useSaved(jobId);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => toggleSave(jobId)}
      className={cn("flex h-13 items-center gap-1.5 rounded-xl border px-4 text-body-1 font-medium text-slate-800", on ? "border-slate-800" : "border-slate-300")}
    >
      <Icon className={cn("size-5", on && "zz-pop fill-baro-blue text-baro-blue")} aria-hidden />
      {/* 사이트 찜 단추 · 미션 · 포인트 알림과 같은 말(12/2) */}
      {on ? "찜 완료" : "찜하기"}
    </button>
  );
}

/** 아래에서 올라오는 고르기 판. */
export function Sheet({
  title,
  options,
  value,
  onPick,
  onClose,
}: {
  title: string;
  options: { id: string; label: string; count?: number }[];
  value: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <SheetFrame label={title} onClose={onClose} className="max-h-[85dvh] overflow-y-auto overscroll-contain px-5 pt-7 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      {(close) => (
      <>
        <h2 className="text-title-3 font-semibold text-slate-900">{title}</h2>
        <ul className="mt-3 divide-y divide-border">
          {options.map((o) => {
            const on = o.id === value;
            return (
              <li key={o.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    onPick(o.id);
                    close();
                  }}
                  className={cn("flex h-15 w-full items-center gap-3 text-left text-body-1", "text-slate-900", on && "font-semibold")}
                >
                  <span className="flex-1">{o.label}</span>
                  {o.count !== undefined && <span className={on ? "" : "text-slate-600"}>{o.count.toLocaleString("ko-KR")}건</span>}
                  <Check className={cn("size-6 shrink-0 text-baro-blue", !on && "invisible")} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      </>
      )}
    </SheetFrame>
  );
}

/** C 안의 공고 한 줄(홈 · 목록 · 지도 공용, 당근 글 줄 모양): 왼쪽 큰 직종 그림, 오른쪽 제목 · 동네 · 거리 · 언제 · 급여 · 근무시간, 오른쪽 아래 하트. */
/** town = 머리에 이미 보이는 동네. 그 동네 공고면 구 이름을 빼고 거리 · 언제만(12/2 글자 줄이기). */
export function FeedItem({ job, town, v = "c" }: { job: Row; town?: string | null; v?: string }) {
  const time = workTime(job);
  return (
    <div className="relative">
      <Link href={`/zz-home/${v}/jobs/${job.id}`} className="flex gap-4 py-5">
        {/* 확정안 지도 목록은 사진이 없어 그림 칸을 뺀다(12/7, 고워크 목록처럼 글자만) */}
        {v !== "final" && (
          <span className="flex size-26 shrink-0 items-center justify-center rounded-xl bg-baro-field">
            <CategoryIcon id={job.category} className="size-12" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 pr-9 text-body-1 leading-[1.4] font-medium break-keep text-slate-900">{job.title}</span>
          <span className="mt-1 block truncate text-body-3 text-slate-500">{[job.district !== town && job.district, `약 ${job.km}km`, ageText(job.age)].filter(Boolean).join(" · ")}</span>
          <span className="mt-1.5 block truncate text-body-1 font-semibold text-slate-900">
            {job.salaryType} {job.salary}
          </span>
          {time && <span className="mt-0.5 block truncate text-body-3 text-slate-600">{time}</span>}
        </span>
      </Link>
      {/* 하트는 오른쪽 위(12/2): 아래에 두면 떠 있는 "지도" 단추에 가렸다. 제목이 그 자리를 비운다. 확정안은 홈과 같은 동그라미 별(12/7) */}
      <SaveStar jobId={job.id} heart={v !== "final"} className={cn("absolute top-2.5", v === "final" ? "-right-1.5" : "-right-2.5")} />
    </div>
  );
}

/**
 * C 일자리 찾기의 촘촘한 줄(12/2): 홈 피드(FeedItem)는 큰 그림으로 둘러보고, 찾기 화면은 작은 그림 · 두 줄 정보로 여러 건을 견주어 고른다.
 * 제목 두 줄, 급여 한 줄, 거리 · 근무시간 · 언제 한 줄. 하트는 오른쪽 위.
 */
export function FeedRow({ job, town }: { job: Row; town?: string | null }) {
  const time = workTime(job);
  return (
    <div className="relative">
      <Link href={`/zz-home/c/jobs/${job.id}`} className="flex gap-3 py-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-baro-field">
          <CategoryIcon id={job.category} className="size-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 pr-9 text-body-1 leading-[1.4] font-medium break-keep text-slate-900">{job.title}</span>
          <span className="mt-1 block truncate text-body-1 font-semibold text-slate-900">
            {job.salaryType} {job.salary}
          </span>
          <span className="mt-0.5 block truncate text-body-3 text-slate-500">
            {[job.district !== town && job.district, `약 ${job.km}km`, time, ageText(job.age)].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>
      <SaveStar jobId={job.id} heart className="absolute top-1.5 -right-2.5" />
    </div>
  );
}
