import type { JobStats } from "@/services/service-stats.service";
import { EmptyLine } from "./stats-primitives";
import { C, Card, Insight, Legend, RankNo, StackBar, fmt, paletteAt, paletteText, pct, topWithOther } from "./stats/ui/kit";

/**
 * 통계 > 서비스별 > 채용공고.
 *
 * 공고는 며칠이면 마감돼 사라진다. 그래서 이 화면은 기간 선택을 따르지 않고 항상 최근 7일만 본다 -
 * 90일치를 섞으면 이미 지원할 수 없는 공고가 순위 위를 차지한다.
 */

/** 많이 본 지역: 1위는 큰 칸, 2위는 중간 칸, 나머지는 작은 칸 */
function RegionTiles({ rows }: { rows: { label: string; count: number }[] }) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  if (rows.length === 0 || total === 0) return <EmptyLine text="이 기간 본 공고가 없어요." />;
  const [first, second, ...rest] = rows;
  const small = rest.slice(0, 6);
  return (
    <div className="flex h-[196px] gap-1.5">
      <div className="flex flex-[7] flex-col justify-between rounded-xl p-4 text-white" style={{ background: C.blueD }}>
        <span className="text-base font-bold">{first.label}</span>
        <span className="text-[28px] font-bold">
          {pct(first.count, total)}
          <span className="text-[13px]">%</span>
          <span className="text-xs font-medium opacity-80"> · {fmt(first.count)}명</span>
        </span>
      </div>
      {second && (
        <div className="flex flex-[6] flex-col gap-1.5">
          <div
            className="flex flex-[2] items-end justify-between rounded-xl px-3.5 py-3 text-white"
            style={{ background: C.blueM }}
          >
            <span className="text-sm font-bold">{second.label}</span>
            <span className="text-[13px] font-semibold">
              {fmt(second.count)} · {pct(second.count, total)}%
            </span>
          </div>
          {small.length > 0 && (
            <div className="grid flex-[2] grid-cols-2 gap-1.5">
              {small.map((r) => (
                <div
                  key={r.label}
                  className="flex items-end justify-between rounded-[10px] px-3 py-2.5 text-[13px] text-[#1E3A8A]"
                  style={{ background: C.blueXL }}
                >
                  <b className="truncate">{r.label}</b>
                  <span className="shrink-0 text-[11px]">
                    {fmt(r.count)} · {pct(r.count, total)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function JobStatsView({ data }: { data: JobStats }) {
  const perViewer = data.totalUniqueViewers > 0 ? Math.round((data.totalViews / data.totalUniqueViewers) * 10) / 10 : 0;
  const top = data.topJobs[0];
  const maxViews = Math.max(1, ...data.topJobs.map((r) => r.viewCount));
  // 6번째 직종부터는 "기타"로 묶는다(색이 모자라 빈 칸처럼 보이지 않게).
  const cats = topWithOther(data.byCategory.map((r) => ({ label: r.key, count: r.uniqueViewers })));
  const catTotal = cats.reduce((s, r) => s + r.count, 0);
  const regions = data.byRegion.map((r) => ({ label: r.key, count: r.uniqueViewers }));
  const window = `최근 ${data.windowDays}일`;

  const tiles = [
    ["조회된 공고", data.viewedJobCount, "건", "상세를 연 공고"],
    // 공고마다 순방문자를 세어 더한 값이라, 공고 5개를 본 1명은 5로 잡힌다.
    ["공고별 순방문자 합", data.totalUniqueViewers, "명", "한 공고 안에서만 같은 사람을 한 번으로"],
    ["총 조회", data.totalViews, "회", `공고 하나당 한 사람이 평균 ${perViewer}회`],
    ["지원 버튼 클릭", data.totalApplyClicks, "번", "누른 횟수 · 한 사람이 여러 번 누르면 여러 번"],
  ] as const;

  return (
    <div className="flex flex-col gap-5">
      <Card title="공고 → 지원까지" desc={`${window} · 상세를 연 공고만`}>
        <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
          {tiles.map(([label, n, unit, note], i) => {
            const hl = i === tiles.length - 1;
            return (
              <div key={label} className="flex flex-col gap-1 rounded-xl p-4" style={{ background: hl ? C.blue : C.panel }}>
                <span className="text-xs" style={{ color: hl ? "rgba(255,255,255,.85)" : C.muted }}>
                  {label}
                </span>
                <span className="text-[30px] font-bold tracking-tight" style={{ color: hl ? "#fff" : C.ink }}>
                  {n.toLocaleString("ko-KR")}
                  <span className="text-[13px] font-medium"> {unit}</span>
                </span>
                <span className="text-[11px]" style={{ color: hl ? "rgba(255,255,255,.85)" : C.muted }}>
                  {note}
                </span>
              </div>
            );
          })}
        </div>
        {data.totalUniqueViewers > 0 && (
          <Insight>
            공고별 순방문자 합 {fmt(data.totalUniqueViewers)}명 · 지원 버튼 클릭 <b>{fmt(data.totalApplyClicks)}번</b>이 있었어요.
            {top && top.viewsPerViewer >= 2 && (
              <>
                {" "}
                1위 공고는 한 사람이 평균 <b>{top.viewsPerViewer}번</b> 다시 봤어요 — 망설이는 신호일 수 있어요.
              </>
            )}
          </Insight>
        )}
      </Card>

      <Card title={`많이 본 공고 TOP ${data.topJobs.length}`} meta={`${window} · 조회된 공고 ${fmt(data.viewedJobCount)}건 중`}>
        {data.topJobs.length === 0 ? (
          <EmptyLine text="이 기간에 열린 공고가 없어요." />
        ) : (
          <div className="flex flex-col">
            <div className="grid grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1fr)_56px] gap-3.5 pb-1.5 text-[11px] text-[#8B95A1]">
              <span />
              <span>공고</span>
              <span>조회수 · 순방문자</span>
              <span className="text-right">지원</span>
            </div>
            {data.topJobs.map((row, i) => (
              <div
                key={row.jobId}
                className="grid grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1fr)_56px] items-center gap-3.5 border-t border-[#F2F4F6] py-2.5"
              >
                <RankNo i={i} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span title={row.title} className="truncate text-sm font-semibold text-[#191F28]">
                    {row.title}
                    {/* 마감된 공고가 위에 올라오면 왜 지원이 안 붙었는지가 설명된다. */}
                    {!row.isActive && (
                      <span className="ml-1.5 rounded bg-[#F2F4F6] px-1.5 py-0.5 text-[11px] font-medium text-[#6B7684]">마감</span>
                    )}
                  </span>
                  <span className="truncate text-xs text-[#8B95A1]">
                    {row.companyName} · {row.jobCategory || "직종 미분류"} · {row.region || "지역 미상"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-2.5 flex-1 rounded-[5px] bg-[#F2F4F6]">
                    <div
                      className="h-full rounded-[5px]"
                      style={{
                        width: `${(row.viewCount / maxViews) * 100}%`,
                        minWidth: 4,
                        background: i === 0 ? C.blueD : row.viewsPerViewer >= 2 ? C.blueM : C.blueL,
                      }}
                    />
                  </div>
                  <span className="w-[72px] text-right text-[13px] tabular-nums">
                    <b style={{ color: row.viewsPerViewer >= 2 ? C.blue : C.sub }}>{fmt(row.viewCount)}회</b>
                    <span className="text-[11px] text-[#8B95A1]"> · {fmt(row.uniqueViewers)}명</span>
                  </span>
                </div>
                <div className="flex justify-end">
                  <span
                    className="rounded-xl px-2 py-1 text-[11px] font-bold"
                    style={{
                      background: row.applyClickCount ? C.greenBg : "transparent",
                      color: row.applyClickCount ? C.green : "#C9CFD8",
                    }}
                  >
                    {row.applyClickCount ? `지원 ${fmt(row.applyClickCount)}` : "—"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))]">
        <Card title="많이 본 직종" meta={`${window} · 직종별 순방문자 합`}>
          {catTotal === 0 ? (
            <EmptyLine text="이 기간 본 공고가 없어요." />
          ) : (
            <>
              <StackBar
                parts={cats.map((r, i) => ({
                  n: r.count,
                  bg: paletteAt(i),
                  fg: paletteText(i),
                  label: r.count / catTotal >= 0.12 ? `${pct(r.count, catTotal)}%` : "",
                }))}
              />
              <Legend items={cats.map((r, i) => ({ name: r.label, n: r.count, bg: paletteAt(i), share: `${pct(r.count, catTotal)}%` }))} />
            </>
          )}
        </Card>
        <Card title="많이 본 지역" meta={`${window} · 지역별 순방문자 합`}>
          <RegionTiles rows={regions} />
        </Card>
      </div>
    </div>
  );
}
