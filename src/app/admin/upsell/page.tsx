import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Layers } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminPageShell } from "@/features/admin/admin-page-shell";
import { requireAdmin } from "@/lib/auth/session";
import { DESIRED_START_TIMING_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import {
  getUpsellMembers,
  TRAINING_LABELS,
  UPSELL_SEGMENTS,
  type UpsellMember,
  type UpsellSegment,
} from "@/services/upsell-segments.service";
import type { DesiredStartTiming } from "@/types";

const DATE = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit" });

/**
 * 관리자 > 업셀링 분류. 직업진단(교육 의향 · 취업 시기 필수 문항 + 1순위 직업 · 필요 자격)으로 회원을 다섯 묶음으로 나눈다.
 * 묶음을 누르면 그 회원만 본다(?seg=course_now). 이름을 누르면 회원 상세(활동 기록)로 간다.
 */
export default async function AdminUpsellPage({ searchParams }: { searchParams: Promise<{ seg?: string }> }) {
  if (!(await requireAdmin("/admin/upsell"))) return null;
  const seg = (await searchParams).seg;
  const selected = UPSELL_SEGMENTS.some((s) => s.key === seg) ? (seg as UpsellSegment) : null;

  let members: UpsellMember[] = [];
  let loadError: string | null = null;
  try {
    members = await getUpsellMembers();
  } catch (error) {
    unstable_rethrow(error);
    loadError = error instanceof Error ? error.message : "불러오지 못했습니다.";
  }

  const counts = Object.fromEntries(UPSELL_SEGMENTS.map((s) => [s.key, members.filter((m) => m.segment === s.key).length]));
  const shown = selected ? members.filter((m) => m.segment === selected) : members;
  const metaOf = new Map(UPSELL_SEGMENTS.map((s) => [s.key, s]));

  return (
    <AdminPageShell
      title="업셀링 분류"
      description="직업진단의 교육 의향 · 취업 희망 시기(필수 문항)와 1순위 직업에 필요한 자격으로 회원을 나눕니다. 필수 문항 전에 진단한 회원은 성향 점수로 추정합니다."
      icon={Layers}
    >
      {loadError ? (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-body-3 text-rose-700">{loadError}</p>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {UPSELL_SEGMENTS.map((s) => {
              const active = selected === s.key;
              return (
                <Link
                  key={s.key}
                  href={active ? "/admin/upsell" : `/admin/upsell?seg=${s.key}`}
                  scroll={false}
                  className={cn(
                    "rounded-xl bg-white p-4 ring-1 transition-colors",
                    active ? "ring-2 ring-brand-blue-500" : "ring-slate-200 hover:ring-slate-300",
                  )}
                >
                  <span className={cn("inline-block rounded-md px-2 py-0.5 text-label-2 font-bold", s.tone)}>{s.label}</span>
                  <p className="mt-2 text-title-2 font-extrabold text-slate-900">{counts[s.key]}명</p>
                  <p className="mt-1 text-label-2 text-slate-500">{s.offer}</p>
                </Link>
              );
            })}
          </div>

          <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/80 hover:bg-slate-50/80">
                    <TableHead className="text-label-2">분류</TableHead>
                    <TableHead className="text-label-2">이름</TableHead>
                    <TableHead className="text-label-2">이유</TableHead>
                    <TableHead className="text-label-2">교육 의향</TableHead>
                    <TableHead className="text-label-2">취업 시기</TableHead>
                    <TableHead className="text-label-2">1순위 직업</TableHead>
                    <TableHead className="text-label-2">없는 자격</TableHead>
                    <TableHead className="text-label-2">보유 자격</TableHead>
                    <TableHead className="text-label-2">상담</TableHead>
                    <TableHead className="text-label-2">진단일</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="py-10 text-center text-body-3 text-slate-400">
                        해당하는 회원이 없어요
                      </TableCell>
                    </TableRow>
                  ) : (
                    shown.map((m) => {
                      const meta = metaOf.get(m.segment)!;
                      return (
                        <TableRow key={m.id}>
                          <TableCell>
                            <span className={cn("whitespace-nowrap rounded-md px-2 py-0.5 text-label-2 font-bold", meta.tone)}>{meta.label}</span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap font-semibold">
                            <Link href={`/admin/users/${m.id}`} className="hover:underline">
                              {m.name}
                            </Link>
                          </TableCell>
                          <TableCell className="min-w-44 text-label-1 text-slate-600">{m.reason}</TableCell>
                          <TableCell className="whitespace-nowrap text-label-1">
                            {m.training ? TRAINING_LABELS[m.training] : "-"}
                            {m.trainingEstimated && <span className="ml-1 text-label-2 text-slate-400">(추정)</span>}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-label-1">
                            {m.startTiming ? (DESIRED_START_TIMING_LABELS[m.startTiming as DesiredStartTiming] ?? m.startTiming) : "-"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-label-1">
                            {m.topOccupation ?? "-"}
                            {m.topScore != null && <span className="ml-1 text-slate-400">{m.topScore}점</span>}
                          </TableCell>
                          <TableCell className="min-w-32 text-label-1 text-rose-600">{m.missingQualifications.join(", ") || "-"}</TableCell>
                          <TableCell className="min-w-32 text-label-1 text-slate-600">{m.heldQualifications.join(", ") || "-"}</TableCell>
                          <TableCell className="text-label-1">{m.consulted ? "신청함" : "-"}</TableCell>
                          <TableCell className="whitespace-nowrap text-label-1 text-slate-500">
                            {m.assessedAt ? DATE.format(new Date(m.assessedAt)) : "-"}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      )}
    </AdminPageShell>
  );
}
