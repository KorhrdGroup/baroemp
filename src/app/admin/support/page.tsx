import Link from "next/link";
import { Coins } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { AdminFilterBar } from "@/features/admin/admin-filter-bar";
import { SupportSyncButton } from "@/features/admin/support-sync-button";
import { SupportActiveToggleButton } from "@/features/admin/support-active-toggle-button";
import { labelDataSource, labelRegion, labelSyncRunStatus } from "@/lib/labels";
import { SUPPORT_CATEGORY_LABELS } from "@/types";
import type { Region } from "@/types";
import { listAdminSupportProgramsWithStats, getSupportSyncOverview } from "@/services/admin-support.service";
import { getSupportResponseAnalytics } from "@/services/support-response-analytics.service";
import { CAREER_RELEVANCE_THRESHOLD } from "@/lib/support/career-relevance";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { kstDateTime } from "@/lib/utils/kst-time";

interface AdminSupportSearchParams {
  provider?: string;
  category?: string;
  region?: string;
  status?: string;
  relevance?: string;
}

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<AdminSupportSearchParams>;
}) {
  await assertAdminPage();
  const sp = await searchParams;
  const [programs, syncOverview, responses] = await Promise.all([
    listAdminSupportProgramsWithStats(),
    getSupportSyncOverview(),
    getSupportResponseAnalytics(),
  ]);

  const filtered = programs.filter((program) => {
    if (sp.provider && sp.provider !== "all" && (program.externalSource ?? "mock") !== sp.provider) return false;
    if (sp.category && sp.category !== "all" && program.category !== sp.category) return false;
    if (sp.region && sp.region !== "all" && (program.regionScope ?? "national") !== sp.region) return false;
    if (sp.status === "active" && !program.isActive) return false;
    if (sp.status === "inactive" && program.isActive) return false;
    if (sp.relevance === "relevant" && (program.careerRelevanceScore ?? 0) < CAREER_RELEVANCE_THRESHOLD) return false;
    if (sp.relevance === "irrelevant" && (program.careerRelevanceScore ?? 0) >= CAREER_RELEVANCE_THRESHOLD) return false;
    return true;
  });

  const providers = [...new Set(programs.map((p) => p.externalSource ?? "mock"))];
  const categories = [...new Set(programs.map((p) => p.category))];
  const regions = [...new Set(programs.map((p) => p.regionScope ?? "national"))];

  const buildHref = (overrides: Partial<AdminSupportSearchParams>) => {
    const next = { ...sp, ...overrides };
    const params = new URLSearchParams();
    if (next.provider && next.provider !== "all") params.set("provider", next.provider);
    if (next.category && next.category !== "all") params.set("category", next.category);
    if (next.region && next.region !== "all") params.set("region", next.region);
    if (next.status && next.status !== "all") params.set("status", next.status);
    if (next.relevance && next.relevance !== "all") params.set("relevance", next.relevance);
    const qs = params.toString();
    return `/admin/support${qs ? `?${qs}` : ""}`;
  };

  return (
    <AdminPageShell
      title="지원금"
      description="정부·지자체 지원사업 목록을 관리합니다. 동기화 버튼으로 공공 API의 지원제도를 바로 가져올 수 있습니다."
      icon={Coins}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <div className="text-label-1 text-slate-600">
            <p>
              가져오는 곳 · <span className="font-semibold text-slate-800">{labelDataSource(syncOverview.providerName)}</span>
              {syncOverview.isMock && (
                <span className="ml-1.5 text-rose-600">(시험용 가짜 데이터 · PUBLIC_SERVICE_API_KEY 없음)</span>
              )}
            </p>
            {syncOverview.latestRun ? (
              <p className="mt-1 text-slate-500">
                최근 동기화 · {(syncOverview.latestRun.completedAt ? kstDateTime(syncOverview.latestRun.completedAt) : "진행중")} ·{" "}
                {labelSyncRunStatus(syncOverview.latestRun.status)} · 신규 {syncOverview.latestRun.newCount} / 업데이트{" "}
                {syncOverview.latestRun.updatedCount} / 비활성 {syncOverview.latestRun.deactivatedCount} / 실패{" "}
                {syncOverview.latestRun.errorCount}
              </p>
            ) : (
              <p className="mt-1 text-slate-400">아직 동기화 이력이 없습니다.</p>
            )}
          </div>
          <SupportSyncButton />
        </div>

        {/* 회원이 진단에서 실제로 무엇을 골랐는지 — 문항별 선택 분포 */}
        <section className="rounded-xl bg-white ring-1 ring-slate-200">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h2 className="text-body-2 font-semibold text-slate-900">지원금찾기 응답 분포</h2>
            <p className="text-label-2 text-slate-400">
              진단 {responses.totalSessions.toLocaleString()}건 · 완료 {responses.completedSessions.toLocaleString()}건
            </p>
          </div>
          {responses.questions.length === 0 ? (
            <p className="px-4 py-6 text-label-2 text-slate-400">
              아직 응답 데이터가 없습니다. 회원이 지원금찾기를 진행하면 여기에 집계됩니다.
            </p>
          ) : (
            <div className="grid gap-x-6 gap-y-5 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {responses.questions.map((q) => {
                const max = Math.max(...q.rows.map((r) => r.count), 1);
                return (
                  <div key={q.question}>
                    <p className="mb-2 text-label-1 font-semibold text-brand-blue-600">
                      {q.question}
                      <span className="ml-1.5 font-normal text-slate-400">응답 {q.answeredCount}건</span>
                    </p>
                    <ul className="flex flex-col gap-1.5">
                      {q.rows.map((r) => (
                        <li key={r.label} className="flex items-center gap-2 text-label-2">
                          <span className="w-32 shrink-0 truncate text-slate-600" title={r.label}>
                            {r.label}
                          </span>
                          <span className="h-1.5 flex-1 rounded-full bg-slate-100">
                            <span
                              className="block h-1.5 rounded-full bg-brand-blue-500"
                              style={{ width: `${Math.max(4, Math.round((r.count / max) * 100))}%` }}
                            />
                          </span>
                          <span className="w-8 shrink-0 text-right font-semibold text-slate-900">{r.count}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <AdminFilterBar
          groups={[
            {
              label: "출처",
              options: [
                { label: "전체", href: buildHref({ provider: "all" }), selected: !sp.provider },
                ...providers.map((p) => ({
                  label: labelDataSource(p),
                  href: buildHref({ provider: p }),
                  selected: sp.provider === p,
                })),
              ],
            },
            {
              label: "카테고리",
              options: [
                { label: "전체", href: buildHref({ category: "all" }), selected: !sp.category },
                ...categories.map((c) => ({
                  label: SUPPORT_CATEGORY_LABELS[c] ?? c,
                  href: buildHref({ category: c }),
                  selected: sp.category === c,
                })),
              ],
            },
            {
              label: "지역",
              options: [
                { label: "전체", href: buildHref({ region: "all" }), selected: !sp.region },
                ...regions.map((r) => ({
                  label: r === "national" ? "전국" : labelRegion(r as Region),
                  href: buildHref({ region: r }),
                  selected: sp.region === r,
                })),
              ],
            },
            {
              label: "상태",
              options: (["all", "active", "inactive"] as const).map((st) => ({
                label: st === "all" ? "전체" : st === "active" ? "노출중" : "비활성",
                href: buildHref({ status: st }),
                selected: (sp.status ?? "all") === st,
              })),
            },
            {
              label: "관련도",
              options: (["all", "relevant", "irrelevant"] as const).map((rel) => ({
                label:
                  rel === "all" ? "전체" : rel === "relevant" ? `적합(≥${CAREER_RELEVANCE_THRESHOLD})` : "부적합",
                href: buildHref({ relevance: rel }),
                selected: (sp.relevance ?? "all") === rel,
              })),
            },
          ]}
        />

        <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                  <TableHead className="text-label-2">지원사업명</TableHead>
                  <TableHead className="text-label-2">운영기관</TableHead>
                  <TableHead className="text-label-2">출처</TableHead>
                  <TableHead className="text-label-2">카테고리</TableHead>
                  <TableHead className="text-label-2">관련도</TableHead>
                  <TableHead className="text-label-2">지역</TableHead>
                  <TableHead className="text-label-2">신청기간</TableHead>
                  <TableHead className="text-label-2">상태</TableHead>
                  <TableHead className="text-label-2">조회/찜/신청</TableHead>
                  <TableHead className="text-label-2">관리</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((program) => (
                  <TableRow key={program.id} className="text-label-1">
                    <TableCell className="max-w-[220px] truncate font-semibold">
                      <Link href={`/support/${program.id}`} target="_blank" className="">
                        {program.title}
                      </Link>
                    </TableCell>
                    <TableCell>{program.organizationName ?? program.organization}</TableCell>
                    <TableCell>{labelDataSource(program.externalSource ?? "mock")}</TableCell>
                    <TableCell>{SUPPORT_CATEGORY_LABELS[program.category] ?? program.category}</TableCell>
                    <TableCell>
                      <Badge
                        className={
                          (program.careerRelevanceScore ?? 0) >= CAREER_RELEVANCE_THRESHOLD
                            ? "rounded-md border-0 bg-brand-blue-50 text-brand-blue-700"
                            : "rounded-md border-0 bg-slate-100 text-slate-500"
                        }
                        title={(program.careerRelevanceReasons ?? []).join(" / ")}
                      >
                        {program.careerRelevanceScore ?? 0}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {program.regionScope === "national" || !program.regionScope
                        ? "전국"
                        : labelRegion(program.regionScope as Region)}
                    </TableCell>
                    <TableCell>{program.applicationPeriod ?? "상시"}</TableCell>
                    <TableCell>
                      <Badge
                        className={
                          program.isActive
                            ? "rounded-md border-0 bg-emerald-50 text-emerald-700"
                            : "rounded-md border-0 bg-slate-100 text-slate-500"
                        }
                      >
                        {program.isActive ? "노출중" : "비활성"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-slate-500">
                      {program.viewCount} / {program.bookmarkCount} / {program.applyClickCount}
                    </TableCell>
                    <TableCell>
                      <SupportActiveToggleButton supportProgramId={program.id} isActive={program.isActive} />
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={10} className="py-10 text-center text-slate-400">
                      조건에 맞는 지원제도가 없습니다.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
    </AdminPageShell>
  );
}
