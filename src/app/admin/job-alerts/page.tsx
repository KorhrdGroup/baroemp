import { BellRing } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { countJobAlertSubscribers, countTodayJobAlertLogs, listRecentJobAlertLogs } from "@/services/job-alert.service";
import { isAlimtalkConfigured } from "@/lib/alimtalk";
import { JobAlertTestForm } from "@/features/admin/job-alert-test-form";
import { formatPhone } from "@/lib/utils/phone";
import { cn } from "@/lib/utils";
import { assertAdminPage } from "@/lib/auth/admin-page-guard";
import { kstDateTime } from "@/lib/utils/kst-time";

const STATUS_CLASS: Record<string, string> = {
  sent: "bg-emerald-50 text-emerald-700",
  failed: "bg-rose-50 text-rose-600",
  skipped: "bg-slate-100 text-slate-500",
  sending: "bg-amber-50 text-amber-700",
  unknown: "bg-amber-50 text-amber-700",
};
// sent 는 "알리고가 접수함"까지다. 카카오 도착 · 문자 대체 여부는 알리고 결과 조회 전엔 모른다(그래서 "발송"이라 적지 않는다).
// sending: 보내기 전 남긴 줄이 그대로(발송 중 끊김) · unknown: 알리고 응답 없음 — 둘 다 같은 공고를 다시 보내지 않는다.
const STATUS_LABEL: Record<string, string> = {
  sent: "접수",
  failed: "실패",
  skipped: "건너뜀",
  sending: "결과 모름(끊김)",
  unknown: "결과 모름",
};
const CHANNEL_LABEL: Record<string, string> = {
  console: "기록만(알리고 미연결)",
  aligo_alimtalk: "알리고 접수(알림톡 · 실패 시 문자)",
  "-": "-",
};

export default async function AdminJobAlertsPage() {
  await assertAdminPage();
  // "오늘" 숫자는 아래 표(최근 200줄)가 아니라 DB 에서 한국 날짜 0시부터 센다 — 하루 200명이 넘어도 맞게.
  const [subscribers, logs, today] = await Promise.all([countJobAlertSubscribers(), listRecentJobAlertLogs(), countTodayJobAlertLogs()]);
  const fmt = (n: number | undefined) => (n === undefined ? "-" : `${n.toLocaleString("ko-KR")}건`);

  return (
    <AdminPageShell
      title="공고 알림"
      description="매일 10시 동의 회원에게 거주지 근처 신규 공고를 1건씩 보냅니다. 알리고 연결 전에는 발송 없이 기록만 남습니다."
      icon={BellRing}
    >
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          { label: "알림 동의 회원", value: `${subscribers.toLocaleString("ko-KR")}명`, sub: undefined as string | undefined },
          { label: "오늘 알리고 접수", value: fmt(today?.accepted), sub: "도착 · 문자 대체 여부는 알리고에서 확인" },
          {
            label: "오늘 실패 / 건너뜀",
            value: today ? `${fmt(today.failed)} / ${fmt(today.skipped)}` : "-",
            sub: today && today.unknown > 0 ? `결과 모름 ${today.unknown.toLocaleString("ko-KR")}건(다시 보내지 않음)` : undefined,
          },
        ].map((k) => (
          <div key={k.label} className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
            <p className="text-label-2 text-slate-500">{k.label}</p>
            <p className="mt-1 text-title-3 font-bold text-slate-900">{k.value}</p>
            {k.sub && <p className="mt-0.5 text-label-2 text-slate-400">{k.sub}</p>}
          </div>
        ))}
      </div>

      <div className="mb-4">
        <JobAlertTestForm configured={isAlimtalkConfigured()} />
      </div>

      <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                <TableHead className="text-label-2">일시</TableHead>
                <TableHead className="text-label-2">회원</TableHead>
                <TableHead className="text-label-2">연락처</TableHead>
                <TableHead className="text-label-2">보낸 공고</TableHead>
                <TableHead className="text-label-2">채널</TableHead>
                <TableHead className="text-label-2">상태</TableHead>
                <TableHead className="text-label-2">사유</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-slate-400">
                    아직 발송 기록이 없습니다. 매일 10시 크론이 돌면 여기에 쌓입니다.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((l) => (
                  <TableRow key={l.id} className="text-label-1">
                    <TableCell className="whitespace-nowrap text-slate-500">
                      {kstDateTime(l.createdAt)}
                    </TableCell>
                    <TableCell className="font-semibold text-slate-900">{l.userName}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatPhone(l.phone)}</TableCell>
                    <TableCell className="max-w-80 break-keep">{l.jobTitle ?? "-"}</TableCell>
                    <TableCell className="whitespace-nowrap text-slate-500">{CHANNEL_LABEL[l.channel] ?? l.channel}</TableCell>
                    <TableCell>
                      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS_CLASS[l.status] ?? "bg-slate-100 text-slate-500")}>
                        {STATUS_LABEL[l.status] ?? l.status}
                      </span>
                    </TableCell>
                    <TableCell className="text-slate-500">{l.reason ?? "-"}</TableCell>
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
