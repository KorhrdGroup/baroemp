import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { MemberJourneyTree } from "@/features/admin/member-journey-tree";
import { InterestBubbles } from "@/features/admin/interest-bubbles";
import { getInterestKeywords } from "@/services/interest-keywords.service";
import { JobTree } from "@/features/admin/job-tree";
import { getJobTree } from "@/services/job-tree.service";
import { getMemberJourney } from "@/services/member-journey.service";
import { cn } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "시각화 | 관리자",
};

/*
  관리자 > 시각화. 숫자 표(통계)와 따로, 그림으로 한눈에 보는 화면을 모은다.
  - 회원 여정: 회원마다 어디까지 왔는지(가입 → 진단 → 이력서 → 지원 → 상담) 트리로.
  - 관심 키워드: 검색어 · 본 직종 · 지역 · 지원금 버블, 누르면 함께 본 것 연결망.
  - 공고 현황: 모집 중 공고를 직종 → 지역으로, 출처(고용24 · 사회복지시설)별로.
*/

const VIEWS = [
  { key: "journey", label: "회원 여정", subtitle: "회원마다 어디까지 왔는지 — 가입 → 진단 → 이력서 → 지원 → 상담 (누적)" },
  { key: "interest", label: "관심 키워드", subtitle: "사람들이 무엇을 찾고 보는지 — 검색어 · 본 직종 · 지역 · 지원금 (버블 크기 = 사람 수)" },
  { key: "jobs", label: "공고 현황", subtitle: "지금 모집 중인 공고 — 직종 → 지역 (고용24 · 사회복지시설)" },
] as const;

const PERIODS = [7, 30, 90] as const;

type ViewKey = (typeof VIEWS)[number]["key"];

function LoadError({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-label-1 text-amber-700">
      <AlertTriangle className="size-4 shrink-0" />
      불러오지 못했습니다 — {message}
    </div>
  );
}

async function JourneyView() {
  const result = await getMemberJourney().then(
    (data) => ({ data, error: null as string | null }),
    (error: unknown) => {
      // 로그인 화면으로 보내는 신호(redirect)는 오류 문구로 바꾸지 않고 그대로 넘긴다.
      unstable_rethrow(error);
      return { data: null, error: error instanceof Error ? error.message : String(error) };
    },
  );
  if (!result.data) return <LoadError message={result.error ?? "알 수 없는 오류"} />;
  return <MemberJourneyTree data={result.data} />;
}

async function InterestView({ days }: { days: number }) {
  const result = await getInterestKeywords(days).then(
    (data) => ({ data, error: null as string | null }),
    (error: unknown) => {
      unstable_rethrow(error);
      return { data: null, error: error instanceof Error ? error.message : String(error) };
    },
  );
  if (!result.data) return <LoadError message={result.error ?? "알 수 없는 오류"} />;
  // 기간이 바뀌면 고른 버블 · 연결망을 비운다(예전 기간 값이 남지 않게).
  return <InterestBubbles key={days} data={result.data} days={days} />;
}

async function JobsView() {
  const result = await getJobTree().then(
    (data) => ({ data, error: null as string | null }),
    (error: unknown) => {
      unstable_rethrow(error);
      return { data: null, error: error instanceof Error ? error.message : String(error) };
    },
  );
  if (!result.data) return <LoadError message={result.error ?? "알 수 없는 오류"} />;
  return <JobTree cells={result.data} />;
}

export default async function AdminVisualPage({ searchParams }: { searchParams: Promise<{ view?: string; period?: string }> }) {
  // 레이아웃도 막지만, 회원 명단이 실리는 화면이라 페이지에서도 다시 본다.
  if (!(await requireAdmin("/admin/visual"))) return <LoadError message="관리자만 볼 수 있습니다." />;
  const { view, period } = await searchParams;
  const days = (PERIODS as readonly number[]).includes(Number(period)) ? Number(period) : 30;
  const active: ViewKey = VIEWS.find((v) => v.key === view)?.key ?? "journey";
  const current = VIEWS.find((v) => v.key === active)!;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-title-3 font-bold text-slate-900">시각화</h1>
          <p className="mt-1 text-label-1 text-slate-500">{current.subtitle}</p>
        </div>
        {active === "interest" && (
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            {PERIODS.map((p) => (
              <Link
                key={p}
                href={`/admin/visual?view=interest&period=${p}`}
                className={cn(
                  "rounded-md px-3 py-1.5 text-label-2 font-medium",
                  p === days ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700",
                )}
              >
                {p}일
              </Link>
            ))}
          </div>
        )}
      </div>
      <nav className="flex flex-wrap gap-1 border-b border-slate-200">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={`/admin/visual?view=${v.key}`}
            className={cn(
              "-mb-px border-b-2 px-4 py-2.5 text-label-1 font-medium transition-colors",
              v.key === active ? "border-brand-blue-500 text-brand-blue-600" : "border-transparent text-slate-500 hover:text-slate-800",
            )}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      <div className="pt-2">
        {active === "journey" && <JourneyView />}
        {active === "interest" && <InterestView days={days} />}
        {active === "jobs" && <JobsView />}
      </div>
    </div>
  );
}

// 지금 상태를 보여 주는 화면이라 캐시하지 않는다.
export const dynamic = "force-dynamic";
