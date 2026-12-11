import { Flag } from "lucide-react";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { ReportHandledButton } from "@/features/admin/report-handled-button";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { AI_REPORT_FEATURES, AI_REPORT_REASONS } from "@/lib/ai/report";
import { APPLICANT_REPORT_REASONS, REPORT_REASONS } from "@/lib/employer/constants";
import { cn } from "@/lib/utils";
import { kstDateTime } from "@/lib/utils/kst-time";
import { listReportsForAdmin, REPORT_KINDS, type AdminReportRow, type ReportKind } from "@/services/admin-reports.service";

export const metadata = { title: "신고 확인 | 관리자" };

/*
  관리자 > 신고 확인(12/11 스토어 검수). 앱은 신고하면 "담당자가 24시간 안에 확인"을 약속한다 — 처리 전 신고는 오래된 것부터,
  24시간이 지난 줄은 빨갛게. 확인 · 조치를 마치면 "처리했어요"(handled_at). 공고 숨김 · 사업자 차단은 사장님 공고 화면에서,
  회원 이용 제한은 회원 상세에서 한다.
*/

const TABS: Record<ReportKind, { label: string; target: string; reasons: Record<string, string> }> = {
  job: { label: "공고 신고", target: "신고된 공고", reasons: REPORT_REASONS },
  applicant: { label: "지원자 신고", target: "신고된 지원자", reasons: APPLICANT_REPORT_REASONS },
  ai: { label: "AI 결과 신고", target: "AI 기능", reasons: AI_REPORT_REASONS },
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** 지금 시각(요청마다 한 번 — 24시간 지난 신고 표시용) */
function nowMs(): number {
  return Date.now();
}

function isKind(v: unknown): v is ReportKind {
  return typeof v === "string" && REPORT_KINDS.includes(v as ReportKind);
}

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await assertAdminPage("/admin/reports");
  const { tab } = await searchParams;
  const view = await listReportsForAdmin();
  // 탭을 안 골랐으면 처리 전 신고가 있는 첫 탭
  const kind: ReportKind = isKind(tab) ? tab : (REPORT_KINDS.find((k) => view.openCounts[k] > 0) ?? "job");
  const rows = view.rows[kind];
  const now = nowMs();

  return (
    <AdminPageShell
      icon={Flag}
      title="신고 확인"
      description="앱에서 들어온 신고예요. 앱이 &quot;24시간 안에 확인&quot;을 약속하니, 처리 전 신고는 오래된 것부터 보고 조치한 뒤 &quot;처리했어요&quot;를 눌러 주세요."
    >
      <nav aria-label="신고 종류" className="flex flex-wrap gap-2">
        {REPORT_KINDS.map((k) => (
          <Link
            key={k}
            href={`/admin/reports?tab=${k}`}
            aria-current={k === kind ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-full border px-4 text-label-1 font-semibold",
              k === kind ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-white text-slate-700",
            )}
          >
            {TABS[k].label}
            {view.openCounts[k] > 0 && (
              <span className={cn("rounded-full px-1.5 text-label-2", k === kind ? "bg-white text-slate-900" : "bg-rose-500 text-white")}>
                {view.openCounts[k]}
              </span>
            )}
          </Link>
        ))}
      </nav>

      {kind === "job" && (
        <p className="text-label-1 text-slate-500">
          공고 숨김 · 되살리기 · 사업자 차단은{" "}
          <Link href="/admin/employer-jobs" className="underline">
            사장님 공고
          </Link>
          에서 해요(되살리면 그 공고의 신고가 모두 처리됨으로 바뀌어요).
        </p>
      )}

      {rows.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-label-1 text-slate-500">들어온 {TABS[kind].label}가 없어요.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>신고 시각</TableHead>
              <TableHead>{TABS[kind].target}</TableHead>
              <TableHead>사유 · 내용</TableHead>
              <TableHead>신고한 사람</TableHead>
              <TableHead className="text-right">처리</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <ReportRow key={r.id} row={r} reasons={TABS[kind].reasons} late={!r.handledAt && now - Date.parse(r.createdAt) > DAY_MS} />
            ))}
          </TableBody>
        </Table>
      )}
    </AdminPageShell>
  );
}

function ReportRow({ row: r, reasons, late }: { row: AdminReportRow; reasons: Record<string, string>; late: boolean }) {
  const target = r.kind === "ai" ? (AI_REPORT_FEATURES[r.targetLabel as keyof typeof AI_REPORT_FEATURES] ?? r.targetLabel) : r.targetLabel;
  return (
    <TableRow className={cn(r.handledAt ? "text-slate-400" : late ? "bg-rose-50" : undefined)}>
      <TableCell className="align-top whitespace-nowrap tabular-nums">
        {kstDateTime(r.createdAt)}
        {late && <span className="mt-0.5 block text-label-2 font-semibold text-rose-600">24시간 지남</span>}
      </TableCell>
      <TableCell className="max-w-56 align-top break-keep whitespace-normal">
        {r.targetHref ? (
          <Link href={r.targetHref} className="underline">
            {target ?? "-"}
          </Link>
        ) : (
          (target ?? "-")
        )}
        {r.businessName && <span className="mt-0.5 block text-label-2 text-slate-500">신고한 사업자: {r.businessName}</span>}
        {r.hiddenByReports && (
          <span className="mt-0.5 block text-label-2 font-semibold text-amber-700">
            신고 누적으로 숨김 중 — &quot;처리했어요&quot;로는 안 풀려요. 되살리려면{" "}
            <Link href="/admin/employer-jobs" className="underline">
              사장님 공고
            </Link>
            에서
          </span>
        )}
      </TableCell>
      <TableCell className="max-w-md align-top break-keep whitespace-normal">
        <span className="font-semibold">{reasons[r.reason] ?? r.reason}</span>
        {r.detail && <span className="mt-1 block whitespace-pre-wrap">{r.detail}</span>}
        {r.excerpt && (
          <details className="mt-1">
            <summary className="cursor-pointer text-label-2 text-slate-500">신고한 AI 결과 보기</summary>
            <p className="mt-1 max-h-60 overflow-auto rounded bg-slate-50 p-2 text-label-2 whitespace-pre-wrap text-slate-700">{r.excerpt}</p>
          </details>
        )}
      </TableCell>
      <TableCell className="align-top whitespace-nowrap">
        {r.reporterId ? (
          <Link href={`/admin/users/${r.reporterId}`} className="underline">
            {r.reporterName ?? "이름 없는 회원"}
          </Link>
        ) : (
          "탈퇴한 회원"
        )}
      </TableCell>
      <TableCell className="text-right align-top">
        {r.handledAt ? (
          <span className="text-label-2 whitespace-nowrap">{kstDateTime(r.handledAt)} 처리</span>
        ) : (
          <ReportHandledButton kind={r.kind} id={r.id} />
        )}
      </TableCell>
    </TableRow>
  );
}
