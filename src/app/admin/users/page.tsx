import Link from "next/link";
import { labelInterest } from "@/features/profile/job-category-options";
import { Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { listAdminUsersPaged } from "@/services/admin-user-list.service";
import { getUserSupportBehaviorSummary } from "@/services/support-behavior-summary.service";
import { EMPLOYMENT_STATUS_LABELS, REGION_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { EmploymentStatus, Region } from "@/types";
import { getSalesLeads } from "@/services/sales-leads.service";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { formatPhone } from "@/lib/utils/phone";

/** 영업 등급 색(영업 리드 화면과 같은 색) */
const PRIORITY_LOOK: Record<1 | 2 | 3, { label: string; cls: string }> = {
  1: { label: "1순위", cls: "bg-[#FDECEC] text-[#D93036]" },
  2: { label: "2순위", cls: "bg-[#FFF1E3] text-[#C2560C]" },
  3: { label: "일반", cls: "bg-slate-100 text-slate-500" },
};

type SupportSegment = "all" | "high_eligibility" | "training_interest" | "regional_interest" | "assessment_completed";

const SEGMENT_LABEL: Record<SupportSegment, string> = {
  all: "전체",
  high_eligibility: "높은 가능성 제도 보유",
  training_interest: "교육지원 관심",
  regional_interest: "지역지원 관심",
  assessment_completed: "지원금 검사 완료",
};

const PAGE_SIZE = 20;

interface AdminUsersSearchParams {
  supportSegment?: string;
  q?: string;
  grade?: string;
  employmentStatus?: string;
  region?: string;
  marketing?: string;
  page?: string;
  /** 영업 등급 거르기: "1" · "2" · "3" */
  priority?: string;
  /** "show" 면 테스트 · 직원 · 관리자 계정도 보인다(기본 숨김) */
  test?: string;
}

function buildHref(sp: AdminUsersSearchParams, patch: Partial<AdminUsersSearchParams>): string {
  const merged = { ...sp, ...patch };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `/admin/users?${qs}` : "/admin/users";
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<AdminUsersSearchParams>;
}) {
  await assertAdminPage();
  const sp = await searchParams;
  const segment = (sp.supportSegment as SupportSegment) ?? "all";
  const page = Math.max(1, Number(sp.page ?? "1") || 1);

  const showTest = sp.test === "show";
  const { items: users, total, hiddenTest } = await listAdminUsersPaged({
    includeTest: showTest,
    page,
    pageSize: PAGE_SIZE,
    keyword: sp.q,
    salesPriority: sp.priority === "1" ? 1 : sp.priority === "2" ? 2 : sp.priority === "3" ? 3 : undefined,
    employmentStatus: sp.employmentStatus as EmploymentStatus | undefined,
    region: sp.region as Region | undefined,
    marketingConsent: sp.marketing === "y" ? true : sp.marketing === "n" ? false : undefined,
  });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // 이사님 요청 9번: 예전 A~D 점수 대신 영업 리드와 같은 등급(1순위 · 2순위 · 일반)과 권할 상품을 보인다.
  // 테스트 · 직원 계정은 영업 리드에서 빠지므로 "—"로 보인다.
  const salesByUser = new Map(
    (await getSalesLeads({ userIds: users.map((u) => u.id) }).catch((e) => {
      console.error("[admin/users] sales leads", e);
      return [];
    })).map((l) => [l.userId, l]),
  );

  // 스펙 24번: 향후 세그먼트 필터를 위한 최소 구현 — 현재 페이지 회원목록에서 지원금 관심 기준으로 거를 수 있다.
  const supportSummaries = new Map(
    await Promise.all(
      users.map(async (u) => [u.id, await getUserSupportBehaviorSummary(u.id)] as const),
    ),
  );

  const filteredUsers = users.filter((u) => {
    if (segment === "all") return true;
    const summary = supportSummaries.get(u.id);
    if (!summary) return false;
    if (segment === "high_eligibility") return summary.highEligibilityCount > 0;
    if (segment === "training_interest") return summary.trainingInterest;
    if (segment === "regional_interest") return summary.regionalInterest;
    if (segment === "assessment_completed") return summary.hasCompletedAssessment;
    return true;
  });

  return (
    <AdminPageShell
      title="회원 관리"
      description={`가입 회원과 취업 정보를 봅니다 (총 ${total.toLocaleString("ko-KR")}명${showTest ? " · 테스트 계정 포함" : ""}).`}
      icon={Users}
    >
      <form className="mb-3 flex flex-wrap items-center gap-2" action="/admin/users" method="get">
        <input
          type="text"
          name="q"
          defaultValue={sp.q ?? ""}
          placeholder="이름 / 이메일 / 전화번호 검색"
          className="h-9 w-56 rounded-md border border-slate-200 px-3 text-label-1"
        />
        <select name="priority" defaultValue={sp.priority ?? ""} className="h-9 rounded-md border border-slate-200 px-2 text-label-1">
          <option value="">영업 등급 전체</option>
          {([1, 2, 3] as const).map((g) => (
            <option key={g} value={String(g)}>
              {PRIORITY_LOOK[g].label}
            </option>
          ))}
        </select>
        <select
          name="employmentStatus"
          defaultValue={sp.employmentStatus ?? ""}
          className="h-9 rounded-md border border-slate-200 px-2 text-label-1"
        >
          <option value="">취업상태 전체</option>
          {Object.entries(EMPLOYMENT_STATUS_LABELS).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
        <select name="region" defaultValue={sp.region ?? ""} className="h-9 rounded-md border border-slate-200 px-2 text-label-1">
          <option value="">지역 전체</option>
          {Object.entries(REGION_LABELS).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
        <select name="marketing" defaultValue={sp.marketing ?? ""} className="h-9 rounded-md border border-slate-200 px-2 text-label-1">
          <option value="">마케팅동의 전체</option>
          <option value="y">동의</option>
          <option value="n">미동의</option>
        </select>
        {showTest && <input type="hidden" name="test" value="show" />}
        <button type="submit" className="h-9 rounded-md bg-brand-blue-400 px-4 text-label-1 font-semibold text-white">
          검색
        </button>
        {(sp.q || sp.priority || sp.employmentStatus || sp.region || sp.marketing) && (
          <Link href="/admin/users" className="text-label-2 text-slate-400">
            초기화
          </Link>
        )}
      </form>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-label-2">
        {/* 테스트 · 직원 · 관리자 계정은 지우지 않고 기본으로 숨긴다(통계 · 영업 리드 · 업셀링 숫자에서도 빠짐). */}
        <Link
          href={buildHref(sp, { test: showTest ? undefined : "show", page: undefined })}
          aria-pressed={showTest}
          className={cn(
            "mr-2 rounded-full px-2.5 py-1 font-semibold",
            showTest ? "bg-rose-50 text-rose-600" : "bg-slate-100 text-slate-500 hover:bg-slate-200",
          )}
        >
          {showTest ? "테스트 계정 숨기기" : `테스트 계정 보기${hiddenTest ? ` (${hiddenTest})` : ""}`}
        </Link>
        <span className="text-slate-400">지원금 세그먼트:</span>
        {(Object.keys(SEGMENT_LABEL) as SupportSegment[]).map((key) => (
          <Link
            key={key}
            href={buildHref(sp, { supportSegment: key === "all" ? undefined : key, page: undefined })}
            className={cn(
              "rounded-full px-2.5 py-1",
              segment === key ? "bg-brand-blue-400 font-semibold text-white" : "bg-slate-100 text-slate-500",
            )}
          >
            {SEGMENT_LABEL[key]}
          </Link>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                <TableHead className="text-label-2">이름</TableHead>
                <TableHead className="text-label-2">이메일</TableHead>
                <TableHead className="text-label-2">전화번호</TableHead>
                <TableHead className="text-label-2">지역</TableHead>
                <TableHead className="text-label-2">취업상태</TableHead>
                <TableHead className="text-label-2">관심 직업</TableHead>
                <TableHead className="text-label-2">유입</TableHead>
                <TableHead className="text-label-2">가입일</TableHead>
                <TableHead className="text-label-2">지원금 관심</TableHead>
                <TableHead className="text-label-2">영업 등급 · 권할 상품</TableHead>
                <TableHead className="text-label-2">마케팅동의</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.map((user) => {
                const summary = supportSummaries.get(user.id);
                return (
                  <TableRow key={user.id} className="text-label-1">
                    <TableCell className="font-semibold">
                      <Link
                        href={`/admin/users/${user.id}`}
                        className="text-brand-blue-600 hover:underline"
                      >
                        {user.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <span>{user.email}</span>
                        {user.isTestAccount && (
                          <Badge
                            className="rounded-md border-0 bg-rose-50 text-label-2 text-rose-600"
                            title={
                              user.isStaff
                                ? "직원 · 관리자 계정이라 통계 · 영업 숫자에서 빠집니다."
                                : "테스트 계정으로 표시돼 통계 · 영업 숫자에서 빠집니다. 회원 상세에서 해제할 수 있어요."
                            }
                          >
                            {user.isStaff ? "직원" : "테스트"}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-slate-600 tabular-nums">{user.phone === "-" ? "-" : formatPhone(user.phone)}</TableCell>
                    <TableCell>{user.region}</TableCell>
                    <TableCell>{user.employmentStatus}</TableCell>
                    <TableCell>{user.primaryInterest ? labelInterest(user.primaryInterest) : "-"}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {user.signupChannel}
                      {user.signupPlatform && <span className="block text-label-2 text-slate-400">{user.signupPlatform}</span>}
                    </TableCell>
                    <TableCell className="text-slate-500">{user.joinedAt}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {summary?.hasCompletedAssessment && (
                          <Badge variant="outline" className="rounded-md text-label-2">
                            검사완료
                          </Badge>
                        )}
                        {summary && summary.highEligibilityCount > 0 && (
                          <Badge className="rounded-md border-0 bg-emerald-50 text-label-2 text-emerald-700">
                            높은가능성 {summary.highEligibilityCount}
                          </Badge>
                        )}
                        {summary?.trainingInterest && (
                          <Badge variant="outline" className="rounded-md text-label-2">
                            #교육지원관심
                          </Badge>
                        )}
                        {summary?.regionalInterest && (
                          <Badge variant="outline" className="rounded-md text-label-2">
                            #지역지원관심
                          </Badge>
                        )}
                        {!summary?.hasCompletedAssessment &&
                          !summary?.trainingInterest &&
                          !summary?.regionalInterest &&
                          (!summary || summary.highEligibilityCount === 0) && (
                            <span className="text-slate-300">-</span>
                          )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {(() => {
                        const lead = salesByUser.get(user.id);
                        if (!lead) return <span className="text-slate-300">-</span>;
                        const look = PRIORITY_LOOK[lead.priority];
                        return (
                          <div className="flex flex-col gap-0.5" title={lead.priorityReasons.join(" · ") || undefined}>
                            <Badge className={cn("w-fit rounded-md border-0 px-2 text-label-2 font-bold", look.cls)}>{look.label}</Badge>
                            {lead.recommendedProduct && (
                              <span className="text-label-2 text-brand-blue-600">{lead.recommendedProduct.name}</span>
                            )}
                          </div>
                        );
                      })()}
                    </TableCell>
                    <TableCell>
                      {/* 스펙 31번: Lead Grade와 별개 축으로 표시 - "영업 가능"이 아니라 "마케팅 수신 동의" 상태만 표시한다. */}
                      {user.marketingConsent ? (
                        <Badge className="rounded-md border-0 bg-brand-blue-50 text-label-2 text-brand-blue-700">동의</Badge>
                      ) : (
                        <Badge variant="outline" className="rounded-md text-label-2 text-slate-400">
                          미동의
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {filteredUsers.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11} className="py-10 text-center text-slate-400">
                    조건에 맞는 회원이 없습니다.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2 text-label-1">
          <Link
            href={buildHref(sp, { page: String(Math.max(1, page - 1)) })}
            className={cn(
              "rounded-md px-3 py-1.5",
              page <= 1 ? "pointer-events-none text-slate-300" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            이전
          </Link>
          <span className="text-slate-500">
            {page} / {totalPages}
          </span>
          <Link
            href={buildHref(sp, { page: String(Math.min(totalPages, page + 1)) })}
            className={cn(
              "rounded-md px-3 py-1.5",
              page >= totalPages ? "pointer-events-none text-slate-300" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            다음
          </Link>
        </div>
      )}
    </AdminPageShell>
  );
}
