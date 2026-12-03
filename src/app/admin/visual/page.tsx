import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { MemberJourneyView } from "@/features/admin/member-journey-view";
import { InterestBubbles } from "@/features/admin/interest-bubbles";
import { getInterestKeywords } from "@/services/interest-keywords.service";
import { JobMap } from "@/features/admin/job-map";
import { getJobTree } from "@/services/job-tree.service";
import { getMemberJourney } from "@/services/member-journey.service";
import { cn } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "시각화 | 관리자",
};

/*
  관리자 > 시각화. 숫자 표(통계)와 따로, 그림으로 한눈에 보는 화면을 모은다.
  - 회원 여정: 회원마다 어디까지 왔는지(가입 → 진단 → 이력서 → 지원 → 상담) — 단계별 · 가입 주차별 전환과 회원 목록.
  - 관심 키워드: 검색어 · 본 직종 · 지역 · 지원금 낱말 구름, 누르면 함께 본 키워드.
  - 공고 현황: 모집 중 공고를 시 · 도 지도로, 지역을 누르면 직종별로. 출처(고용24 · 사회복지시설)로 거른다.
*/

const VIEWS = [
  { key: "journey", label: "회원 여정", subtitle: "회원마다 어디까지 왔는지 — 가입 → 진단 → 이력서 → 지원 → 상담 (누적)" },
  { key: "interest", label: "관심 키워드", subtitle: "사람들이 무엇을 찾고 보는지 — 검색어 · 본 직종 · 지역 · 지원금 (글자 크기 = 사람 수)" },
  { key: "jobs", label: "공고 현황", subtitle: "지금 모집 중인 공고 — 지역 → 직종 (고용24 · 사회복지시설)" },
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
  return <MemberJourneyView data={result.data} />;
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
  return <JobMap cells={result.data} />;
}

export default async function AdminVisualPage({ searchParams }: { searchParams: Promise<{ view?: string; period?: string }> }) {
  // 레이아웃도 막지만, 회원 명단이 실리는 화면이라 페이지에서도 다시 본다.
  if (!(await requireAdmin("/admin/visual"))) return <LoadError message="관리자만 볼 수 있습니다." />;
  const { view, period } = await searchParams;
  const days = (PERIODS as readonly number[]).includes(Number(period)) ? Number(period) : 30;
  const active: ViewKey = VIEWS.find((v) => v.key === view)?.key ?? "journey";
  const current = VIEWS.find((v) => v.key === active)!;

  return (
    <div className="flex max-w-[1360px] flex-col gap-5 text-[#191F28]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight">시각화</h1>
          <p className="text-sm text-[#6B7684]">{current.subtitle}</p>
        </div>
        {active === "interest" && (
          <div className="flex rounded-[10px] bg-[#EEF0F3] p-[3px] text-[13px]">
            {PERIODS.map((p) => (
              <Link
                key={p}
                href={`/admin/visual?view=interest&period=${p}`}
                className={cn(
                  "rounded-lg px-3.5 py-[7px] transition-colors",
                  p === days
                    ? "bg-white font-semibold text-[#191F28] shadow-[0_1px_2px_rgba(0,0,0,.08)]"
                    : "text-[#6B7684] hover:text-[#191F28]",
                )}
              >
                {p}일
              </Link>
            ))}
          </div>
        )}
      </div>
      <nav className="flex flex-wrap gap-1 border-b border-[#E5E8EB]">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={`/admin/visual?view=${v.key}`}
            className={cn(
              "-mb-px border-b-2 px-4 py-3 text-[15px] whitespace-nowrap transition-colors",
              v.key === active
                ? "border-[#2563EB] font-bold text-[#2563EB]"
                : "border-transparent font-medium text-[#6B7684] hover:text-[#191F28]",
            )}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      <div>
        {active === "journey" && <JourneyView />}
        {active === "interest" && <InterestView days={days} />}
        {active === "jobs" && <JobsView />}
      </div>
    </div>
  );
}

// 지금 상태를 보여 주는 화면이라 캐시하지 않는다.
export const dynamic = "force-dynamic";
