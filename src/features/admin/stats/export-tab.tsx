import { EXPORT_DOMAINS, EXPORT_LABELS } from "@/services/admin-export.service";

export function ExportTab({ days }: { days: number }) {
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
    </div>
  );
}
