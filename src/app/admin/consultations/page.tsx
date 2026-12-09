import Link from "next/link";
import { MessageSquare } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { ConsultationStatusSelect } from "@/features/admin/consultation-status-select";
import {
  CONSULTATION_CHANNEL_LABELS,
  CONSULTATION_STATUS_LABELS,
  listConsultationRequests,
} from "@/services/consultation-requests.service";
import { formatPhone } from "@/lib/utils/phone";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { kstDateTime } from "@/lib/utils/kst-time";
import { ADMIN_POINT_USE_STATUS_LABELS, isPointUseTopic, stripPointUsePrefix } from "@/lib/points/use-places";
import {
  CONSULTATION_FILTERS,
  CONSULTATION_PAGE_SIZE,
  consultationListHref,
  parseConsultationFilter,
  parsePage,
  pointUseAdminHref,
  totalPages as countPages,
  type ConsultationFilter,
} from "@/lib/consultation/admin-list";
import { cn } from "@/lib/utils";

const FILTER_LABELS: Record<ConsultationFilter, string> = { ...CONSULTATION_STATUS_LABELS, all: "전체" };

function formatRequestedAt(iso: string): string {
  // "2026-09-01 14:03" 꼴(한국 시각). 신청 순서 파악이 목적이라 초 단위까지는 필요 없다.
  return kstDateTime(iso);
}

/**
 * 관리자 > 취업 컨설팅. 주소: /admin/consultations?status=new|contacted|…|all&page=2
 * 기본 탭은 "새 신청"(처리 전) — 아무도 처리하지 않은 신청이 먼저 보이게(12/9 점검: 운영 7건이 모두 새 신청으로 남아 있었다).
 */
export default async function AdminConsultationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[]; page?: string | string[] }>;
}) {
  await assertAdminPage();
  const raw = await searchParams;
  const filter = parseConsultationFilter(raw.status);
  const page = parsePage(raw.page);
  const { items: requests, total, counts } = await listConsultationRequests({ filter, page, pageSize: CONSULTATION_PAGE_SIZE });
  const pages = countPages(total, CONSULTATION_PAGE_SIZE);

  return (
    <AdminPageShell
      title="취업 컨설팅"
      description="1:1 취업컨설팅 신청 현황입니다. 처음엔 아직 처리하지 않은 새 신청만 보입니다(최근 신청이 위). 연락한 뒤 처리 상태를 바꿔 주세요."
      icon={MessageSquare}
    >
      <nav aria-label="처리 상태" className="flex flex-wrap gap-1.5">
        {CONSULTATION_FILTERS.map((f) => {
          const active = f === filter;
          return (
            <Link
              key={f}
              href={consultationListHref(f)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-full px-3 py-1.5 text-label-1 font-semibold ring-1",
                active ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50",
              )}
            >
              {FILTER_LABELS[f]}
              <span className={cn("ml-1 tabular-nums", active ? "text-white/80" : f === "new" && counts.new > 0 ? "text-atomic-blue-600" : "text-slate-400")}>
                {counts[f].toLocaleString("ko-KR")}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                <TableHead className="text-label-2">처리 상태</TableHead>
                <TableHead className="text-label-2">신청일시</TableHead>
                <TableHead className="text-label-2">이름</TableHead>
                <TableHead className="text-label-2">연락처</TableHead>
                <TableHead className="text-label-2">희망 채널</TableHead>
                <TableHead className="text-label-2">상담 주제</TableHead>
                <TableHead className="text-label-2">회원 여부</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-slate-400">
                    {page > 1 && total > 0
                      ? "이 쪽에는 신청이 없습니다. 앞 쪽으로 돌아가 주세요."
                      : filter === "all"
                        ? "아직 신청이 없습니다. 컨설팅 신청이 접수되면 여기에 쌓입니다."
                        : filter === "new"
                          ? "처리 전 신청이 없습니다."
                          : `'${FILTER_LABELS[filter]}' 상태인 신청이 없습니다.`}
                  </TableCell>
                </TableRow>
              ) : (
                requests.map((req) => (
                  <TableRow key={req.id} className="text-label-1">
                    <TableCell className="whitespace-nowrap">
                      {req.pointUse ? (
                        // 포인트 사용 신청 줄: 사용 신청이 처리 전이면 여기서 상태를 바꿔도 회원 포인트가 잠긴 채로 남는다(DB 0115)
                        // → 포인트 관리에서 먼저 처리. 처리(사용 처리 · 취소)가 끝난 줄만 여기서 상태를 정리할 수 있다.
                        <div className="space-y-1">
                          {req.pointUse.status && req.pointUse.status !== "requested" && (
                            <ConsultationStatusSelect id={req.id} status={req.status} />
                          )}
                          <span
                            className={cn(
                              "inline-block rounded-md px-1.5 py-0.5 text-label-2 font-semibold",
                              req.pointUse.status === "requested" || !req.pointUse.status
                                ? "bg-amber-50 text-amber-700"
                                : "bg-slate-100 text-slate-600",
                            )}
                          >
                            포인트 {req.pointUse.status ? ADMIN_POINT_USE_STATUS_LABELS[req.pointUse.status] : "신청(상태 모름)"}
                          </span>
                          <Link href={pointUseAdminHref(req.pointUse.requestId)} className="block text-label-2 font-semibold text-brand-blue-600 hover:underline">
                            {req.pointUse.status === "requested" || !req.pointUse.status ? "포인트 관리에서 처리 →" : "포인트 관리에서 보기 →"}
                          </Link>
                        </div>
                      ) : (
                        <ConsultationStatusSelect id={req.id} status={req.status} />
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-slate-500">
                      {formatRequestedAt(req.requestedAt)}
                    </TableCell>
                    <TableCell className="font-semibold text-slate-900">{req.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatPhone(req.phone)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {req.channel ? (CONSULTATION_CHANNEL_LABELS[req.channel] ?? req.channel) : "-"}
                    </TableCell>
                    <TableCell className="max-w-80 break-keep text-slate-600">
                      {/* 앱 교육포인트 쓰기로 들어온 신청(12/9, DB 0115): 머리 "[바로취업_포인트]"를 딱지로. 처리는 포인트 관리 > 사용 신청에서 */}
                      {isPointUseTopic(req.topic) ? (
                        <>
                          <span className="mr-1.5 inline-block rounded-md bg-amber-100 px-1.5 py-0.5 text-label-2 font-bold text-amber-800">
                            바로취업_포인트
                          </span>
                          <span className="whitespace-pre-line">{stripPointUsePrefix(req.topic ?? "")}</span>
                        </>
                      ) : (
                        // 앱 신청은 "궁금한 것: …" 줄과 적은 내용을 빈 줄로 나눠 보낸다 — 줄바꿈을 살린다
                        <span className="whitespace-pre-line">{req.topic ?? "-"}</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-slate-500">
                      {req.userId ? `회원${req.memberName ? ` (${req.memberName})` : ""}` : "비회원"}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-label-1">
          {page > 1 ? (
            <Link href={consultationListHref(filter, page - 1)} className="text-brand-blue-600 hover:underline">
              이전
            </Link>
          ) : (
            <span className="text-slate-300">이전</span>
          )}
          <span className="text-slate-500">
            {page} / {pages}
          </span>
          {page < pages ? (
            <Link href={consultationListHref(filter, page + 1)} className="text-brand-blue-600 hover:underline">
              다음
            </Link>
          ) : (
            <span className="text-slate-300">다음</span>
          )}
        </div>
      )}
    </AdminPageShell>
  );
}

export const dynamic = "force-dynamic";
