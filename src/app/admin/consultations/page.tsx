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
  getConsultationRequests,
} from "@/services/consultation-requests.service";
import { formatPhone } from "@/lib/utils/phone";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { kstDateTime } from "@/lib/utils/kst-time";
import { isPointUseTopic, stripPointUsePrefix } from "@/lib/points/use-places";

function formatRequestedAt(iso: string): string {
  // "2026-09-01 14:03" 꼴(한국 시각). 신청 순서 파악이 목적이라 초 단위까지는 필요 없다.
  return kstDateTime(iso);
}

export default async function AdminConsultationsPage() {
  await assertAdminPage();
  const requests = await getConsultationRequests();

  return (
    <AdminPageShell
      title="취업 컨설팅"
      description="1:1 취업컨설팅 신청 현황입니다. 최근 신청이 위에 오며, 연락한 뒤 처리 상태를 바꿔 주세요."
      icon={MessageSquare}
    >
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
                    아직 신청이 없습니다. 컨설팅 신청이 접수되면 여기에 쌓입니다.
                  </TableCell>
                </TableRow>
              ) : (
                requests.map((req) => (
                  <TableRow key={req.id} className="text-label-1">
                    <TableCell className="whitespace-nowrap">
                      <ConsultationStatusSelect id={req.id} status={req.status} />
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
    </AdminPageShell>
  );
}

export const dynamic = "force-dynamic";
