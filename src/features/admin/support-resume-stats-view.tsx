import type { CountRow, ResumeStats, SupportStats } from "@/services/service-stats.service";
import { EmptyLine } from "./stats-primitives";
import { BigStat, C, Card, Dots, Insight, Legend, Ring, StackBar, fmt, paletteAt, paletteText, pct, topWithOther } from "./stats/ui/kit";

/**
 * 20칸 색 목록(한 칸 = 5%). 내림한 뒤 남은 칸은 소수점이 큰 항목부터 1칸씩 준다
 * (남은 칸을 마지막 항목에 몰아주면 그 항목만 부풀어 보인다).
 */
function waffleCells(rows: { count: number }[], total: number): string[] {
  const exact = rows.map((r) => (r.count / Math.max(total, 1)) * 20);
  const cells = exact.map(Math.floor);
  let left = 20 - cells.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, rem: v - Math.floor(v) })).sort((a, b) => b.rem - a.rem);
  for (const { i } of order) {
    if (left <= 0) break;
    cells[i] += 1;
    left -= 1;
  }
  return cells.flatMap((n, i) => Array.from({ length: n }, () => paletteAt(i)));
}

/** 20칸(한 칸 = 5%) 와플 + 목록. 위에서부터 진한 파랑. */
function Waffle({ title, rows: allRows, meta }: { title: string; rows: CountRow[]; meta: string }) {
  // 색이 5가지라 6번째부터는 "기타"로 묶는다(지역은 17개 시도까지 나올 수 있다).
  const rows = topWithOther(allRows);
  const total = rows.reduce((s, r) => s + r.count, 0);
  const cells = waffleCells(rows, total);
  return (
    <Card title={title} meta={meta}>
      {total === 0 ? (
        <EmptyLine text="완료한 진단이 아직 없어요." />
      ) : (
        <>
          <div className="grid grid-cols-10 gap-1.5">
            {cells.map((bg, k) => (
              <div key={k} className="aspect-square rounded-md" style={{ background: bg }} />
            ))}
          </div>
          <Legend items={rows.map((r, i) => ({ name: r.label, n: r.count, bg: paletteAt(i), share: `${pct(r.count, total)}%` }))} />
        </>
      )}
    </Card>
  );
}

/** 통계 > 서비스별 > 지원금. 진단을 끝까지 하는지, 어떤 조건의 사람이 오는지를 본다. */
export function SupportStatsView({ data, days }: { data: SupportStats; days: number }) {
  const stopped = data.startedCount - data.completedCount;
  return (
    <div className="flex flex-col gap-5">
      <section className="grid items-center gap-8 rounded-2xl border border-[#ECEEF1] bg-white p-6 sm:grid-cols-[auto_minmax(0,1fr)]">
        <Ring value={data.completionRatePercent} label="완료율" />
        <div className="flex flex-col gap-4">
          <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
            <BigStat label="진단 시작" value={data.startedCount} unit="건" note={`최근 ${days}일`} />
            <BigStat
              label="진단 완료"
              value={data.completedCount}
              unit="건"
              color={C.blue}
              note={stopped > 0 ? `${fmt(stopped)}건이 중간에 멈춤` : "멈춘 진단 없음"}
              noteColor={stopped > 0 ? C.red : C.faint}
            />
          </div>
          {data.startedCount > 0 && (
            <Dots n={data.startedCount} filled={data.completedCount} max={30} size={28} emptyStyle="dashed" />
          )}
        </div>
      </section>
      {/* 아래 분포는 모두 완료한 진단 기준이다. 중간에 멈춘 답변은 조건이 덜 채워져 섞으면 왜곡된다. */}
      <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
        <Waffle title="지역" rows={data.byRegion} meta={`완료 ${fmt(data.completedCount)}건 기준`} />
        <Waffle title="취업상태" rows={data.byEmploymentStatus} meta={`완료 ${fmt(data.completedCount)}건 기준`} />
        <Waffle title="소득수준" rows={data.byIncomeBand} meta={`완료 ${fmt(data.completedCount)}건 기준`} />
      </div>
    </div>
  );
}

const countOf = (rows: CountRow[], label: string) => rows.find((r) => r.label === label)?.count ?? 0;

/** 통계 > 서비스별 > 이력서. 얼마나 쓰다 마는지, 첨삭까지 가는지를 본다. */
export function ResumeStatsView({ data, days }: { data: ResumeStats; days: number }) {
  // 라벨은 service-stats.service 의 RESUME_STATUS_LABELS · REVIEW_STATUS_LABELS 와 같아야 한다.
  const flow: [string, number][] = [
    ["작성 중", countOf(data.byStatus, "작성 중")],
    ["작성 완료", countOf(data.byStatus, "작성 완료")],
    // 첨삭을 요청한 문서 전부(요청 · 첨삭 중 · 끝남). 끝난 것을 빼면 다 끝났을 때 0 으로 보인다.
    ["첨삭 요청", countOf(data.byReviewStatus, "첨삭 요청") + countOf(data.byReviewStatus, "첨삭 중") + countOf(data.byReviewStatus, "첨삭 완료")],
    ["첨삭 완료", countOf(data.byReviewStatus, "첨삭 완료")],
  ];
  const [, done, requested] = flow.map(([, n]) => n);
  const templates = topWithOther(data.byTemplate);
  const templateTotal = templates.reduce((s, r) => s + r.count, 0);
  const avg = data.totalCount > 0 ? data.avgCompleteness : 0;

  return (
    <div className="flex flex-col gap-5">
      <Card title="쓰기부터 첨삭까지" desc={`최근 ${days}일 작성 문서 ${fmt(data.totalCount)}건`}>
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(140px,1fr))]">
          {flow.map(([label, n], i) => {
            // "작성 중 0건"은 다 썼다는 뜻이라 경고가 아니다. 빨간 점선은 첨삭 단계가 0일 때만.
            const warn = n === 0 && i >= 2;
            return (
              <div
                key={label}
                className="flex flex-col gap-2.5 rounded-xl p-4"
                style={{ background: warn ? "#FFF8F6" : C.panel, border: warn ? "1px dashed #FFC9BE" : "1px solid transparent" }}
              >
                <span className="text-xs font-semibold" style={{ color: warn ? C.red : C.muted }}>
                  {i + 1} · {label}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {Array.from({ length: Math.min(Math.max(n, 1), 12) }, (_, k) => (
                    <span
                      key={k}
                      className="h-7 w-[22px] rounded"
                      style={{
                        background: n ? (i === 0 ? C.blueL : C.blue) : "transparent",
                        border: n ? "none" : warn ? "1.5px dashed #FF8A75" : "1.5px dashed #D5DAE0",
                      }}
                    />
                  ))}
                  {n > 12 && <span className="text-xs text-[#8B95A1]">…</span>}
                </div>
                <span className="text-2xl font-bold" style={{ color: warn ? C.red : C.ink }}>
                  {fmt(n)}
                  <span className="text-xs font-medium"> 건</span>
                </span>
              </div>
            );
          })}
        </div>
        {done > 0 && requested === 0 && (
          <Insight tone="red">
            첨삭 요청 <b>0건</b> — 다 쓴 {fmt(done)}건도 첨삭으로 넘어가지 않았어요. 작성 완료 화면에 첨삭 버튼을 크게.
          </Insight>
        )}
      </Card>
      <div className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))]">
        <Card title="평균 완성도" meta="건수로 가중한 평균">
          <div className="flex items-baseline gap-1">
            <span className="text-[44px] font-bold tracking-tight">{data.totalCount > 0 ? avg : "—"}</span>
            {data.totalCount > 0 && <span className="text-lg text-[#8B95A1]">%</span>}
          </div>
          <div className="relative h-4 rounded-lg bg-[#F2F4F6]">
            <div
              className="h-full rounded-lg"
              style={{ width: `${Math.min(100, avg)}%`, background: `linear-gradient(90deg, ${C.blueL}, ${C.blue})` }}
            />
            {[25, 50, 75].map((t) => (
              <span key={t} className="absolute -top-1 -bottom-1 w-px bg-[#D1D6DB]" style={{ left: `${t}%` }} />
            ))}
          </div>
          <div className="flex justify-between text-[11px] text-[#8B95A1]">
            {["0", "25", "50", "75", "100%"].map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
        </Card>
        <Card title="템플릿" meta={`총 ${fmt(templateTotal)}건`}>
          {templateTotal === 0 ? (
            <EmptyLine text="이 기간 작성한 문서가 없어요." />
          ) : (
            <>
              <StackBar
                parts={templates.map((r, i) => ({
                  n: r.count,
                  bg: paletteAt(i),
                  fg: paletteText(i),
                  label: r.count / templateTotal >= 0.15 ? `${pct(r.count, templateTotal)}%` : "",
                }))}
              />
              <Legend
                items={templates.map((r, i) => ({
                  name: r.label.length > 20 ? `${r.label.slice(0, 8)}…` : r.label,
                  n: r.count,
                  bg: paletteAt(i),
                  share: `${pct(r.count, templateTotal)}%`,
                  mono: r.label.length > 20,
                }))}
              />
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
