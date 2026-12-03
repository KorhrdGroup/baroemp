import Link from "next/link";
import { Briefcase } from "lucide-react";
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
import { JobSyncButton } from "@/features/admin/job-sync-button";
import { JobActiveToggleButton } from "@/features/admin/job-active-toggle-button";
import { labelDataSource, labelRegion, labelSyncRunStatus } from "@/lib/labels";
import { listAdminJobsWithStats, getJobSyncOverview } from "@/services/admin-job.service";
import { getSegmentAnalyticsSnapshot } from "@/services/segment-analytics.service";
import type { SegmentActivityRow, SegmentTopList } from "@/services/segment-analytics.service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { kstDate, kstDateTime } from "@/lib/utils/kst-time";

function SegmentCard({ title, rows }: { title: string; rows: SegmentActivityRow[] }) {
  return (
    <Card className="rounded-xl border-0 bg-white py-0 shadow-none ring-1 ring-slate-200">
      <CardHeader className="border-b border-slate-100 px-4 py-3">
        <CardTitle className="text-label-1">{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-4 py-3">
        {rows.filter((r) => r.jobViews + r.jobApplyClicks > 0).length === 0 ? (
          <p className="py-3 text-center text-label-2 text-slate-400">아직 데이터가 없습니다</p>
        ) : (
          <ul className="space-y-1.5">
            {rows
              .filter((r) => r.jobViews + r.jobApplyClicks > 0)
              .map((r) => (
                <li key={r.segment} className="flex justify-between text-label-1">
                  <span className="font-medium text-slate-700">{r.segment}</span>
                  <span className="text-slate-500">
                    조회 <b className="text-slate-900">{r.jobViews}</b> · 지원{" "}
                    <b className="text-slate-900">{r.jobApplyClicks}</b>
                  </span>
                </li>
              ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function SegmentTopCard({ title, groups }: { title: string; groups: SegmentTopList[] }) {
  return (
    <Card className="rounded-xl border-0 bg-white py-0 shadow-none ring-1 ring-slate-200">
      <CardHeader className="border-b border-slate-100 px-4 py-3">
        <CardTitle className="text-label-1">{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-4 py-3">
        {groups.length === 0 ? (
          <p className="py-3 text-center text-label-2 text-slate-400">아직 데이터가 없습니다</p>
        ) : (
          groups.map((g) => (
            <div key={g.segment} className="border-b border-slate-100 py-1.5 last:border-b-0">
              <p className="text-label-1 font-semibold text-brand-blue-600">{g.segment}</p>
              <ul className="mt-0.5 space-y-0.5">
                {g.items.map((item) => (
                  <li key={item.key} className="flex justify-between text-label-2 text-slate-600">
                    <span className="truncate pr-2">{item.key}</span>
                    <span className="shrink-0 font-semibold">{item.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

interface AdminJobsSearchParams {
  provider?: string;
  category?: string;
  region?: string;
  status?: string;
}

export default async function AdminJobsPage({
  searchParams,
}: {
  searchParams: Promise<AdminJobsSearchParams>;
}) {
  await assertAdminPage();
  const sp = await searchParams;
  const [jobs, syncOverview, segment] = await Promise.all([
    listAdminJobsWithStats(),
    getJobSyncOverview(),
    getSegmentAnalyticsSnapshot(),
  ]);

  const filtered = jobs.filter((job) => {
    if (sp.provider && sp.provider !== "all" && (job.externalSource ?? "direct") !== sp.provider) return false;
    if (sp.category && job.jobCategory !== sp.category) return false;
    if (sp.region && job.region !== sp.region) return false;
    if (sp.status === "active" && !job.isActive) return false;
    if (sp.status === "inactive" && job.isActive) return false;
    return true;
  });

  const providers = [...new Set(jobs.map((j) => j.externalSource ?? "direct"))];
  const regions = [...new Set(jobs.map((j) => j.region))];

  const buildHref = (overrides: Partial<AdminJobsSearchParams>) => {
    const next = { ...sp, ...overrides };
    const params = new URLSearchParams();
    if (next.provider && next.provider !== "all") params.set("provider", next.provider);
    if (next.category) params.set("category", next.category);
    if (next.region && next.region !== "all") params.set("region", next.region);
    if (next.status && next.status !== "all") params.set("status", next.status);
    const qs = params.toString();
    return `/admin/jobs${qs ? `?${qs}` : ""}`;
  };

  return (
    <AdminPageShell
      title="채용공고"
      description="전국 채용공고 수집 현황을 관리합니다. 동기화 버튼으로 외부 공고를 바로 가져올 수 있습니다."
      icon={Briefcase}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 ring-1 ring-slate-200">
          <div className="text-label-1 text-slate-600">
            <p>
              가져오는 곳 · <span className="font-semibold text-slate-800">{labelDataSource(syncOverview.providerName)}</span>
              {syncOverview.isMock && <span className="ml-1.5 text-rose-600">(시험용 가짜 데이터 · WORK24_API_KEY 없음)</span>}
            </p>
            {/* 아래 "최근 동기화"는 그 회차의 실적일 뿐이라, 실제 보유 건수를 먼저 보여준다. */}
            <p className="mt-1">
              보유 공고 <span className="font-semibold text-slate-800">{syncOverview.totalJobCount.toLocaleString()}건</span>
              <span className="text-slate-400"> · 노출중 {syncOverview.activeJobCount.toLocaleString()}건</span>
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
          <JobSyncButton />
        </div>

        {/* 누가 어떤 공고를 보는지 — 세그먼트 클릭 분석 */}
        <div className="grid gap-4 lg:grid-cols-3">
          <SegmentCard title="연령대별 활동 (조회/지원)" rows={segment.ageGroupActivity} />
          <SegmentTopCard title="연령대별 많이 본 직종" groups={segment.topJobCategoriesByAgeGroup} />
          <SegmentTopCard title="취업상태별 많이 본 직종" groups={segment.topJobCategoriesByEmploymentStatus} />
        </div>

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
              label: "지역",
              options: [
                { label: "전체", href: buildHref({ region: "all" }), selected: !sp.region },
                ...regions.map((r) => ({
                  label: labelRegion(r),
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
          ]}
        />

        {/* 목록은 최신 500건만 불러온다(6만+건 전체 조회는 타임아웃). 전체 건수는 상단에 표시한다. */}
        <p className="text-label-2 text-slate-400">
          최신 {jobs.length.toLocaleString()}건 표시 (필터 적용 {filtered.length.toLocaleString()}건) · 전체{" "}
          {syncOverview.totalJobCount.toLocaleString()}건
        </p>

        <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                  <TableHead className="text-label-2">공고명</TableHead>
                  <TableHead className="text-label-2">회사</TableHead>
                  <TableHead className="text-label-2">출처</TableHead>
                  <TableHead className="text-label-2">지역</TableHead>
                  <TableHead className="text-label-2">직종</TableHead>
                  <TableHead className="text-label-2">급여</TableHead>
                  <TableHead className="text-label-2">등록일</TableHead>
                  <TableHead className="text-label-2">마감일</TableHead>
                  <TableHead className="text-label-2">상태</TableHead>
                  <TableHead className="text-label-2">조회/찜/지원</TableHead>
                  <TableHead className="text-label-2">관리</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((job) => (
                  <TableRow key={job.id} className="text-label-1">
                    <TableCell className="max-w-[220px] truncate font-semibold">
                      <Link href={`/jobs/${job.id}`} target="_blank" className="">
                        {job.title}
                      </Link>
                    </TableCell>
                    <TableCell>{job.companyName}</TableCell>
                    <TableCell>{labelDataSource(job.externalSource ?? "direct")}</TableCell>
                    <TableCell>{labelRegion(job.region)}</TableCell>
                    <TableCell>{job.jobCategory}</TableCell>
                    <TableCell>{job.salaryText ?? "-"}</TableCell>
                    <TableCell>{job.postedAt ? job.postedAt.slice(0, 10) : kstDate(job.createdAt)}</TableCell>
                    <TableCell>{job.applyDeadline ? job.applyDeadline.slice(0, 10) : "상시"}</TableCell>
                    <TableCell>
                      <Badge
                        className={
                          job.isActive
                            ? "rounded-md border-0 bg-emerald-50 text-emerald-700"
                            : "rounded-md border-0 bg-slate-100 text-slate-500"
                        }
                      >
                        {job.isActive ? "노출중" : "비활성"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-slate-500">
                      {job.viewCount} / {job.bookmarkCount} / {job.applyClickCount}
                    </TableCell>
                    <TableCell>
                      <JobActiveToggleButton jobId={job.id} isActive={job.isActive} />
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={11} className="py-10 text-center text-slate-400">
                      조건에 맞는 채용공고가 없습니다.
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
