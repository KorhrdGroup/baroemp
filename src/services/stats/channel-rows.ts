// 상대 경로: node:test 로 이 파일을 직접 돌릴 때도 불러올 수 있게.
import { channelLabel } from "../../lib/stats/labels";

/**
 * DB 가 준 경로별 숫자를 화면 이름으로 합친다. "ig" 와 "instagram" 처럼 값은 달라도 이름이 같으면 한 줄이 된다.
 * 많은 순서로 놓고, "모름"은 많더라도 맨 아래에 둔다(1등 경로처럼 읽히지 않게).
 */
export function mergeByChannel<K extends string>(
  rows: readonly ({ channel: string } & Record<K, number>)[],
  keys: readonly K[],
  orderBy: K,
): ({ key: string; label: string } & Record<K, number>)[] {
  const merged = new Map<string, { key: string; label: string } & Record<K, number>>();
  for (const row of rows) {
    const label = channelLabel(row.channel);
    const prev = merged.get(label);
    const next = { key: row.channel, label, ...prev } as { key: string; label: string } & Record<K, number>;
    for (const k of keys) (next as Record<K, number>)[k] = Number(prev?.[k] ?? 0) + Number(row[k] ?? 0);
    merged.set(label, next);
  }
  const last = (r: { key: string }) => (r.key === "(unknown)" ? 1 : 0);
  return [...merged.values()].sort((a, b) => last(a) - last(b) || b[orderBy] - a[orderBy]);
}

export type EntryPlatform = "web" | "app_ios" | "app_android";
export type VisitRow = {
  platform: string;
  channel: string;
  visitors: number;
  glanced: number;
  signups: number;
  completed: number;
  consultations: number;
};
const VISIT_SUMS = ["visitors", "glanced", "signups", "completed", "consultations"] as const;

/** 들어온 곳(웹 · 앱스토어 앱 · 플레이스토어 앱)별 합계. 방문이 없어도 세 줄 모두 준다. */
export function sumByPlatform(rows: readonly VisitRow[]) {
  return (["web", "app_ios", "app_android"] as const).map((platform: EntryPlatform) => {
    const sum = { platform, visitors: 0, glanced: 0, signups: 0, completed: 0, consultations: 0 };
    for (const r of rows) if (r.platform === platform) for (const k of VISIT_SUMS) sum[k] += Number(r[k] ?? 0);
    return sum;
  });
}

/** 경로별 합계 + 들어온 곳별 방문 수. 앱을 그냥 연 사람은 웹의 "직접 들어옴"과 섞이지 않게 따로 둔다. */
export function visitsByChannel(rows: readonly VisitRow[]) {
  return mergeByChannel(
    rows.map((r) => ({
      ...r,
      channel: r.channel === "(direct)" && r.platform !== "web" ? "(app)" : r.channel,
      web: r.platform === "web" ? r.visitors : 0,
      ios: r.platform === "app_ios" ? r.visitors : 0,
      android: r.platform === "app_android" ? r.visitors : 0,
    })),
    ["visitors", "web", "ios", "android", "signups", "completed", "consultations"],
    "visitors",
  );
}

/**
 * 앱 설치 링크를 누른 기록의 경로. 꼬리표가 없으면 우리 사이트를 본 적 있는 브라우저인지로 나눈다.
 * 그 표시(비회원 번호)도 없으면 사람인지 알 수 없다 — 밤낮없이 몇 시간마다 찍히는 로봇이 여기에 모인다.
 */
export function installChannel(channel: unknown, anonymousId: string | undefined): string {
  if (typeof channel === "string" && channel) return channel;
  return anonymousId ? "(site)" : "(no-visit)";
}
