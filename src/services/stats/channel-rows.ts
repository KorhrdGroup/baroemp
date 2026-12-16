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
