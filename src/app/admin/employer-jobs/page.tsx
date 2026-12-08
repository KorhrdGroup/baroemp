import { Store } from "lucide-react";
import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { EmployerAdminButtons } from "@/features/admin/employer-admin-buttons";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { kstDateTime } from "@/lib/utils/kst-time";
import { listEmployerJobsForAdmin } from "@/services/employer/employer-admin.service";

const HIDDEN_LABEL: Record<string, string> = {
  reports: "신고 누적",
  admin: "관리자",
  business_blocked: "사업자 차단",
  owner_withdrawn: "사장님 탈퇴",
};

export default async function AdminEmployerJobsPage() {
  await assertAdminPage("/admin/employer-jobs");
  const rows = await listEmployerJobsForAdmin();
  return (
    <AdminPageShell icon={Store} title="사장님 공고" description="사장님 보드로 올라온 공고 · 신고 · 차단">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>올린 시각</TableHead>
            <TableHead>공고</TableHead>
            <TableHead>사업자</TableHead>
            <TableHead>상태</TableHead>
            <TableHead>신고</TableHead>
            <TableHead>지원</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            return (
              <TableRow key={r.jobId} className={r.isNew ? "bg-amber-50/60" : undefined}>
                <TableCell>
                  {kstDateTime(r.createdAt)}
                  {r.isNew && " · 새 글"}
                </TableCell>
                <TableCell>
                  <Link href={`/jobs/${r.jobId}`} className="underline">
                    {r.title}
                  </Link>
                </TableCell>
                <TableCell>
                  {r.businessName}
                  {r.businessBlocked && " (차단)"}
                </TableCell>
                <TableCell>
                  {r.hiddenReason
                    ? `숨김 · ${HIDDEN_LABEL[r.hiddenReason] ?? r.hiddenReason}`
                    : r.isActive
                      ? "게시 중"
                      : "마감"}
                </TableCell>
                <TableCell className={r.reportCount > 0 ? "font-bold text-rose-600" : undefined}>
                  {r.reportCount}
                </TableCell>
                <TableCell>{r.applicantCount}</TableCell>
                <TableCell>
                  <EmployerAdminButtons
                    jobId={r.jobId}
                    hidden={Boolean(r.hiddenReason)}
                    hiddenReason={r.hiddenReason}
                    businessId={r.businessId}
                    blocked={r.businessBlocked}
                    ownerWithdrawn={r.ownerWithdrawn}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </AdminPageShell>
  );
}
