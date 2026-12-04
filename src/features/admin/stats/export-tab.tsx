import { EXPORT_DOMAINS, EXPORT_LABELS, isExportDomain } from "@/services/admin-export.service";
import { listRecentExports } from "@/services/admin-export-log.service";
import { kstDateTime } from "@/lib/utils/kst-time";

export async function ExportTab({ days }: { days: number }) {
  const logs = await listRecentExports(20);
  return (
    <div className="flex flex-col gap-[18px]">
      <span className="text-sm text-[#4E5968]">
        선택한 기간(<b>최근 {days}일</b>) 기준 · 도메인마다 목록 시트 + 요약 시트 · 영업리드는 전체 회원 기준
      </span>
      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
        {EXPORT_DOMAINS.map((domain) => (
          // 파일 내려받기 주소라 Link(클라이언트 이동)가 아니라 a 로 연다.
          <a
            key={domain}
            href={`/api/admin/export/${domain}?days=${days}`}
            className="group flex flex-col gap-4 rounded-2xl border border-[#ECEEF1] bg-white p-5 transition-colors hover:border-[#C7D7FA]"
          >
            <div className="flex items-start justify-between">
              <div className="grid h-[52px] w-11 place-items-end justify-center rounded-md border border-[#BDEBD2] bg-[#E7F8EF] pb-1.5 text-[10px] font-extrabold text-[#0F9D58]">
                XLSX
              </div>
              <span className="rounded-[10px] bg-[#F2F4F6] px-2 py-0.5 text-[11px] text-[#6B7684]">
                {domain === "leads" ? "전체 회원" : `최근 ${days}일`}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-base font-bold text-[#191F28]">{EXPORT_LABELS[domain]}</span>
              <span className="text-xs text-[#8B95A1]">목록 시트 + 요약 시트</span>
            </div>
            <div className="flex h-10 items-center justify-center rounded-[10px] bg-[#EEF4FF] text-sm font-semibold text-[#2563EB] transition-colors group-hover:bg-[#2563EB] group-hover:text-white">
              ↓ 받기
            </div>
          </a>
        ))}
      </div>
      <ExportLog logs={logs} />
    </div>
  );
}

/** 누가 · 언제 · 무엇을 내려받았나(이사님 요청 10번). 관리자만 받을 수 있고, 받을 때마다 여기에 남는다. */
function ExportLog({ logs }: { logs: Awaited<ReturnType<typeof listRecentExports>> }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-[#ECEEF1] bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-bold text-[#191F28]">내려받기 기록</span>
        <span className="text-xs text-[#8B95A1]">관리자만 받을 수 있고, 받을 때마다 남습니다 · 최근 20건</span>
      </div>
      {logs === null ? (
        <p className="text-[13px] text-[#B42318]">기록을 불러오지 못했습니다.</p>
      ) : logs.length === 0 ? (
        <p className="text-[13px] text-[#8B95A1]">아직 내려받은 기록이 없습니다.</p>
      ) : (
        <table className="w-full text-left text-[13px] text-[#333D4B]">
          <thead className="text-xs text-[#8B95A1]">
            <tr>
              <th className="py-1.5 font-medium">언제</th>
              <th className="py-1.5 font-medium">누가</th>
              <th className="py-1.5 font-medium">무엇을</th>
              <th className="py-1.5 text-right font-medium">줄 수</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className="border-t border-[#F2F4F6]">
                <td className="py-1.5 whitespace-nowrap">{kstDateTime(l.createdAt)}</td>
                <td className="py-1.5">{l.adminName || l.adminEmail || "(지워진 계정)"}</td>
                <td className="py-1.5">
                  {isExportDomain(l.domain) ? EXPORT_LABELS[l.domain] : l.domain}
                  {l.domain !== "leads" && l.days != null && <span className="text-[#8B95A1]"> · 최근 {l.days}일</span>}
                  {!l.ok && <span className="ml-1 text-[#B42318]">· 실패</span>}
                </td>
                <td className="py-1.5 text-right">{l.rowCount != null ? l.rowCount.toLocaleString("ko-KR") : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
