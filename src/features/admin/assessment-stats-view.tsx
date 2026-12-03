import type { AssessmentStats, QuestionDropoffRow } from "@/services/assessment-stats.service";
import { EmptyLine } from "./stats-primitives";
import { BigStat, C, Card, Insight, Legend, RankNo, Ring, StackBar, paletteAt, paletteText, pct, fmt } from "./stats/ui/kit";

/**
 * 통계 > 서비스별 > 직업진단.
 * 완료율 도넛 → 문항별 남은 사람(선 + 목록) → [어느 분류에서 멈췄나 | 1순위로 추천된 직업]
 */

/** 위쪽 끝을 보기 좋은 수로 (11 → 12, 37 → 40) */
function niceMax(n: number): number {
  if (n <= 4) return 4;
  const step = n <= 20 ? 4 : n <= 60 ? 10 : n <= 200 ? 50 : 100;
  return Math.ceil(n / step) * step;
}

/**
 * 문항별 남은 사람. 바로 앞 문항 대비 몇 %가 남았는지를 본다.
 * 누적 응답 수만 보면 뒤로 갈수록 줄어드는 게 당연해 보여서 어느 문항이 문제인지 안 드러난다.
 */
function QuestionDropoff({ rows, worst }: { rows: QuestionDropoffRow[]; worst: QuestionDropoffRow | null }) {
  const first = rows[0]?.answeredCount ?? 0;
  if (rows.length === 0) {
    return (
      <Card title="문항별 남은 사람">
        <EmptyLine text="이 기간 진단 응답이 없어요." />
      </Card>
    );
  }
  const max = niceMax(Math.max(...rows.map((r) => r.answeredCount), 1));
  const last = Math.max(rows.length - 1, 1);
  const xAt = (i: number) => (i / last) * 100;
  const yAt = (n: number) => 100 - (n / max) * 100;
  const pts = rows.map((r, i) => `${xAt(i) * 10},${yAt(r.answeredCount) * 2}`).join(" ");
  const worstIdx = worst ? rows.findIndex((r) => r.orderIndex === worst.orderIndex) : -1;
  const ticks = [max, (max * 3) / 4, max / 2, max / 4, 0];
  // 문항이 1개뿐이면 last 가 1 이어도 rows[1] 이 없다 - 있는 문항 번호만 눈금으로 쓴다.
  const xTicks = [...new Set([0, Math.round(last / 4), Math.round(last / 2), Math.round((last * 3) / 4), last])].filter(
    (i) => i < rows.length,
  );

  return (
    <Card title="문항별 남은 사람" desc={`첫 문항 ${fmt(first)}명 기준 · 회색 점은 프로필로 대체되는 문항`}>
      {worst && (
        <Insight tone="amber">
          ⚠ <b>{worst.orderIndex + 1}번 “{worst.questionText}”</b>에서 앞 문항의 {worst.retentionPercent}%만 남았어요. 손볼 곳이
          하나라면 여기.
        </Insight>
      )}
      <div>
        <div className="relative mt-2 ml-7 h-[200px]">
          <div className="absolute inset-0 flex flex-col justify-between">
            {ticks.map((y) => (
              <div key={y} className="relative border-t border-dashed border-[#ECEEF1]">
                <span className="absolute -top-[7px] -left-7 text-[10px] text-[#8B95A1]">{Math.round(y)}</span>
              </div>
            ))}
          </div>
          <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <polygon points={`0,200 ${pts} 1000,200`} fill="rgba(37,99,235,.10)" />
            <polyline points={pts} fill="none" stroke={C.blue} strokeWidth={2} vectorEffect="non-scaling-stroke" />
          </svg>
          {rows.map((r, i) => {
            const hot = i === worstIdx;
            return (
              <div
                key={r.orderIndex}
                title={`${r.orderIndex + 1}. ${r.questionText} · ${fmt(r.answeredCount)}명`}
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
                style={{
                  left: `${xAt(i)}%`,
                  top: `${yAt(r.answeredCount)}%`,
                  width: hot ? 14 : 8,
                  height: hot ? 14 : 8,
                  background: hot ? C.amber : r.isSkippable ? "#C9CFD8" : C.blue,
                  boxShadow: hot ? `0 0 0 1px ${C.amber}` : undefined,
                }}
              />
            );
          })}
          {worst && worstIdx >= 0 && (
            <div
              className="absolute -translate-x-1/2 rounded-md px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-white"
              style={{
                left: `${Math.min(Math.max(xAt(worstIdx), 6), 94)}%`,
                top: `calc(${yAt(rows[worstIdx].answeredCount)}% - 30px)`,
                background: C.amber,
              }}
            >
              {worst.orderIndex + 1}번 · {worst.retentionPercent}%
            </div>
          )}
        </div>
        <div className="relative mt-1 ml-7 h-3 text-[10px] text-[#8B95A1]">
          {xTicks.map((i) => (
            <span key={i} className="absolute -translate-x-1/2" style={{ left: `${xAt(i)}%` }}>
              {rows[i].orderIndex + 1}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-2 grid gap-x-7 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))]">
        {rows.map((r) => {
          const isWorst = worst?.orderIndex === r.orderIndex;
          const rate = r.isSkippable ? null : r.retentionPercent;
          return (
            <div
              key={r.orderIndex}
              className="grid grid-cols-[22px_minmax(0,1fr)_28px_44px] items-center gap-2.5 border-b border-[#F2F4F6] py-2 text-[13px]"
            >
              <span className="text-[11px] text-[#B0B8C1]">{r.orderIndex + 1}</span>
              <span
                title={r.questionText}
                className="truncate"
                style={{ color: isWorst ? "#C2410C" : r.isSkippable ? C.ghost : C.ink, fontWeight: isWorst ? 700 : 400 }}
              >
                {r.questionText}
              </span>
              <span className="text-right font-semibold tabular-nums">{fmt(r.answeredCount)}</span>
              <span
                className="text-right text-[11px] font-semibold tabular-nums"
                style={{ color: rate === null ? "#D1D6DB" : rate < 90 ? "#C2410C" : C.green }}
              >
                {rate === null ? "—" : `${rate}%`}
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** 어느 분류에서 멈췄나. 완료 세션은 마지막 분류에 머물러 있어 이탈에서 뺀다. */
function SectionDropoff({ rows }: { rows: AssessmentStats["sectionProgress"] }) {
  const total = rows.reduce((s, r) => s + r.droppedCount, 0);
  return (
    <Card title="어느 분류에서 멈췄나" meta={`미완료 ${fmt(total)}건`}>
      {total === 0 ? (
        <EmptyLine text="중간에 멈춘 진단이 없어요." />
      ) : (
        <>
          <StackBar
            height={36}
            parts={rows.map((r, i) => ({
              n: r.droppedCount,
              bg: paletteAt(i),
              fg: paletteText(i),
              label: r.droppedCount / total >= 0.25 ? `${r.label} ${fmt(r.droppedCount)}` : "",
            }))}
          />
          <Legend items={rows.map((r, i) => ({ name: r.label, n: r.droppedCount, bg: paletteAt(i), share: `${pct(r.droppedCount, total)}%` }))} />
        </>
      )}
    </Card>
  );
}

function RecommendationRanking({ rows }: { rows: AssessmentStats["recommendations"] }) {
  const total = rows.reduce((s, r) => s + r.count, 0);
  const max = Math.max(...rows.map((r) => r.count), 1);
  // 칸 수: 최다 건수만큼(4~10칸). 많으면 비율로 채운다.
  const blocks = Math.min(Math.max(max, 4), 10);
  return (
    <Card title="1순위로 추천된 직업" meta={`완료 ${fmt(total)}건`}>
      {rows.length === 0 ? (
        <EmptyLine text="이 기간 진단을 마친 사람이 없어요." />
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((r, i) => {
            const filled = Math.round((r.count / max) * blocks);
            return (
              <div key={r.occupationName} className="grid grid-cols-[24px_minmax(0,1fr)_120px_24px] items-center gap-2.5 text-[13px]">
                <RankNo i={i} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-semibold">{r.occupationName}</span>
                  {/* 이 직업을 받은 사람들이 어느 연령대인지가 콘텐츠를 고를 근거가 된다. */}
                  <span className="text-[11px] text-[#8B95A1]">{[r.topAgeGroup, `${r.avgScore}점`].filter(Boolean).join(" · ")}</span>
                </span>
                <div className="flex gap-[3px]">
                  {Array.from({ length: blocks }, (_, k) => (
                    <span
                      key={k}
                      className="h-3.5 flex-1 rounded-[3px]"
                      style={{ background: k < filled ? (i < 2 ? C.blue : C.blueL) : C.track }}
                    />
                  ))}
                </div>
                <b className="text-right tabular-nums">{fmt(r.count)}</b>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export function AssessmentStatsView({ data, days }: { data: AssessmentStats; days: number }) {
  const stopped = data.startedCount - data.completedCount;
  return (
    <div className="flex flex-col gap-5">
      <section className="grid items-center gap-8 rounded-2xl border border-[#ECEEF1] bg-white p-6 sm:grid-cols-[auto_minmax(0,1fr)]">
        <Ring value={data.completionRatePercent} label="완료율" />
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
          <BigStat
            label="평균 소요"
            value={data.avgMinutes > 0 ? data.avgMinutes : "—"}
            unit={data.avgMinutes > 0 ? "분" : undefined}
            note={
              data.durationSampleCount > 0 ? `중앙값 ${data.medianMinutes}분 · 표본 ${fmt(data.durationSampleCount)}건` : "완료 건이 없어요"
            }
          />
        </div>
      </section>
      <QuestionDropoff rows={data.questionDropoff} worst={data.worstDropoff} />
      <div className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))]">
        <SectionDropoff rows={data.sectionProgress} />
        <RecommendationRanking rows={data.recommendations} />
      </div>
    </div>
  );
}
