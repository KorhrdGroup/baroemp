import { Download } from "lucide-react";
import { EXPORT_DOMAINS, EXPORT_LABELS } from "@/services/admin-export.service";

export function ExportTab({ days }: { days: number }) {
  return (
    <div className="space-y-3">
      <p className="text-label-1 text-slate-500">
        선택한 기간(최근 {days}일) 기준입니다. 도메인마다 목록 시트 한 장과 요약 시트가 담깁니다. 영업리드는 기간과
        무관하게 전체 회원 기준입니다.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {EXPORT_DOMAINS.map((domain) => (
          // 파일 내려받기 주소라 Link(클라이언트 이동)가 아니라 a 로 연다.
          <a
            key={domain}
            href={`/api/admin/export/${domain}?days=${days}`}
            className="flex items-center justify-between rounded-xl bg-white px-4 py-3 text-label-1 font-medium text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-brand-blue-50 hover:text-brand-blue-700"
          >
            {EXPORT_LABELS[domain]}
            <Download className="size-4" />
          </a>
        ))}
      </div>
    </div>
  );
}
