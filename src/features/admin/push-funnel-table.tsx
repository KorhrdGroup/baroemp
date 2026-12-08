import { cn } from "@/lib/utils";
import { Bar, EmptyLine, percent } from "./stats-primitives";
import { PUSH_ACTION_HOURS, type PushFunnel, type PushFunnelRow } from "@/services/push-funnel.service";

/*
  관리자 > 앱 푸시 아래 "푸시별 반응" (이사님 요청 30번).
  최근 보낸 푸시부터: 받은 사람 → 열어 본 사람 → 연 뒤 행동한 사람.
  - 받은 사람 = 회원 수 + 비로그인 기기 수. 테스트 계정 · 직원은 뺀다.
  - 열어 봄 비율은 받은 사람 중, 행동 비율은 열어 본 사람 중.
  - 맨 아래 회색 줄은 어느 푸시인지 모르는 열기(이 기능 전 기록). 받은 수를 몰라 비율은 없다.
*/

const WHEN = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const n = (v: number) => v.toLocaleString("ko-KR");
/** 받은 뒤 다른 계정으로 로그인해 열면 받은 수보다 연 수가 많을 수 있어 100%에서 멈춘다. */
const rate = (part: number, total: number) => Math.min(100, percent(part, total));

function Rate({ count, total, unit, color }: { count: number; total: number | null; unit: string; color: string }) {
  return (
    <div className="flex min-w-[120px] flex-col gap-1.5">
      <p className="flex items-baseline gap-1.5 tabular-nums">
        <b className="text-[15px] text-[#191F28]">{n(count)}</b>
        <span className="text-xs text-[#6B7684]">{unit}</span>
        {total !== null && <span className="ml-auto text-[13px] font-bold" style={{ color }}>{total > 0 ? `${rate(count, total)}%` : "-"}</span>}
      </p>
      {total !== null && <Bar pct={rate(count, total)} color={color} className="h-1.5" />}
    </div>
  );
}

function CampaignRow({ row }: { row: PushFunnelRow }) {
  const received = row.members + row.guests;
  return (
    <tr className="border-t border-[#F2F4F6] align-top">
      <td className="py-4 pr-4 text-[13px] whitespace-nowrap text-[#6B7684] tabular-nums">{row.sentAt ? WHEN.format(new Date(row.sentAt)) : "-"}</td>
      <td className="py-4 pr-4">
        <div className="flex max-w-[320px] flex-col gap-1">
          <p className="flex items-center gap-1.5">
            <span
              className={cn(
                "shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold",
                row.target === "all" ? "bg-[#EEF4FF] text-[#2563EB]" : "bg-[#F2F4F6] text-[#4E5968]",
              )}
            >
              {row.target === "all" ? "전체" : "회원 한 명"}
            </span>
            <b className="truncate text-[14px] text-[#191F28]">{row.title}</b>
          </p>
          <p className="line-clamp-1 text-[13px] text-[#6B7684]">{row.body}</p>
          {row.url && row.url !== "/" && <p className="font-mono text-[11px] text-[#8B95A1]">{row.url}</p>}
        </div>
      </td>
      <td className="py-4 pr-4">
        <p className="tabular-nums">
          <b className="text-[15px] text-[#191F28]">{n(received)}</b>
          <span className="ml-1 text-xs text-[#6B7684]">명</span>
        </p>
        <p className="mt-1 text-xs text-[#8B95A1] tabular-nums">
          회원 {n(row.members)} · 비로그인 {n(row.guests)}
          {row.devicesSent === null ? " · 보내는 중" : row.devicesFailed ? ` · 실패 ${n(row.devicesFailed)}대` : ""}
        </p>
      </td>
      <td className="py-4 pr-4">
        <Rate count={row.opened} total={received} unit="명 열어 봄" color="#2563EB" />
      </td>
      <td className="py-4">
        <Rate count={row.acted} total={row.opened} unit="명 행동" color="#0F9D58" />
      </td>
    </tr>
  );
}

export function PushFunnelTable({ funnel }: { funnel: PushFunnel }) {
  const campaigns = funnel.rows.filter((r) => r.campaignId);
  const unknown = funnel.rows.find((r) => !r.campaignId);

  return (
    <section className="flex flex-col gap-5 rounded-[20px] border border-[#ECEEF1] bg-white p-7">
      <header className="flex flex-col gap-1.5">
        <h2 className="text-lg font-bold tracking-tight text-[#191F28]">푸시별 반응</h2>
        <p className="text-[13px] leading-relaxed break-keep text-[#6B7684]">
          최근 보낸 푸시부터 받은 사람 → 열어 본 사람 → 열고 {PUSH_ACTION_HOURS}시간 안에 행동한 사람을 셉니다. 같은 사람이 여러 번 열어도 1명이에요.
          <br />
          행동: 공고 상세 · 찜 · 지원하기, 지원금 상세 · 찜 · 신청 · 찾기, 상담 신청, 직업 진단, 이력서 만들기. 테스트 계정 · 직원과 시험 발송(내 기기)은 뺐어요.
        </p>
      </header>

      {funnel.failed ? (
        <p className="rounded-xl bg-[#FFF4F2] px-4 py-3 text-[13px] font-semibold text-[#B42318]">
          푸시별 숫자를 불러오지 못했어요. (DB 에 0108 마이그레이션이 적용됐는지 확인해 주세요)
        </p>
      ) : campaigns.length === 0 && !unknown ? (
        <EmptyLine text="아직 기록된 푸시가 없어요. 이제부터 보내는 푸시는 여기에 쌓여요." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left">
            <thead>
              <tr className="text-xs font-semibold text-[#8B95A1]">
                <th className="pb-2 pr-4 font-semibold">보낸 때</th>
                <th className="pb-2 pr-4 font-semibold">푸시</th>
                <th className="pb-2 pr-4 font-semibold">받은 사람</th>
                <th className="pb-2 pr-4 font-semibold">열어 봄 (받은 사람 중)</th>
                <th className="pb-2 font-semibold">행동 (열어 본 사람 중)</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((row) => (
                <CampaignRow key={row.campaignId} row={row} />
              ))}
              {campaigns.length === 0 && (
                <tr className="border-t border-[#F2F4F6]">
                  <td colSpan={5} className="py-6 text-center text-[13px] text-[#8B95A1]">
                    아직 기록된 푸시가 없어요. 이제부터 보내는 푸시는 여기에 쌓여요.
                  </td>
                </tr>
              )}
              {unknown && (
                <tr className="border-t border-[#F2F4F6] bg-[#F9FAFB] align-top">
                  <td className="py-4 pr-4 text-[13px] text-[#8B95A1]">-</td>
                  <td className="py-4 pr-4">
                    <b className="text-[14px] text-[#4E5968]">어느 푸시인지 모름</b>
                    <p className="mt-1 max-w-[320px] text-xs leading-relaxed break-keep text-[#8B95A1]">
                      푸시별 기록을 남기기 전에 연 알림이에요. 몇 명이 받았는지 몰라 열어 봄 비율은 없어요.
                    </p>
                  </td>
                  <td className="py-4 pr-4 text-[13px] text-[#8B95A1]">알 수 없음</td>
                  <td className="py-4 pr-4">
                    <Rate count={unknown.opened} total={null} unit="명 열어 봄" color="#2563EB" />
                  </td>
                  <td className="py-4">
                    <Rate count={unknown.acted} total={unknown.opened} unit="명 행동" color="#0F9D58" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
