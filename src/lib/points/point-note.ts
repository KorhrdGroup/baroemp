/*
  서버에서 쌓인 교육포인트를 다음 화면에서 알리기 위한 짧은 쪽지(쿠키) — 서버 · 화면이 같이 쓰는 이름 · 읽기 규칙.
  서버 액션이 적립한 뒤 화면을 옮기거나(온보딩 → 다음 화면, 진단 → 결과) 결과만 돌려줄 때(이력서 저장)
  금액을 따로 넘길 길이 없어 알림이 빠졌다(12-14 안드로이드 테스트). 쓰기는 services/points.service(notePointsEarned),
  읽고 지우기는 features/points/points-toast(flushPointNotes).
  쪽지는 알림 문구일 뿐이다 — 손으로 바꿔도 포인트는 바뀌지 않는다(적립은 서버에서 끝났다).
*/
export const POINT_NOTE_COOKIE = "baro_pts_note";

export interface PointNote {
  /** 같은 쪽지를 두 번 알리지 않게(화면이 지운 사이 다른 요청이 옛 쪽지를 다시 써 보내는 틈, Opus 리뷰) */
  id?: string;
  amount: number;
  label: string;
}

/** 쿠키 값 → 쪽지 목록. 모양이 틀리거나 금액이 이상하면 버린다 */
export function parsePointNotes(raw: string | undefined | null): PointNote[] {
  if (!raw) return [];
  try {
    // 서버(Next 쿠키)가 값을 한 번 인코딩해 보낸다 — 브라우저에서 읽으면 인코딩된 채, 서버에서 읽으면 풀린 채다. 둘 다 받는다
    const list = (raw.startsWith("[") ? JSON.parse(raw) : JSON.parse(decodeURIComponent(raw))) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (n): n is PointNote =>
          Boolean(n) &&
          typeof (n as PointNote).label === "string" &&
          Number.isInteger((n as PointNote).amount) &&
          (n as PointNote).amount > 0 &&
          (n as PointNote).amount <= 100_000,
      )
      .map((n) => ({ ...(typeof n.id === "string" ? { id: n.id.slice(0, 20) } : {}), amount: n.amount, label: n.label.slice(0, 40) }))
      .slice(-5);
  } catch {
    return [];
  }
}

/** 쿠키에 넣을 값(인코딩은 Next 쿠키가 한다) */
export function serializePointNotes(notes: PointNote[]): string {
  return JSON.stringify(notes.slice(-5));
}

/** 여러 건이면 한 번에(알림은 하나씩 덮어 그려진다): 합계와 " · "로 이은 이름 */
export function mergePointNotes(notes: PointNote[]): PointNote | null {
  if (notes.length === 0) return null;
  const labels = [...new Set(notes.map((n) => n.label))];
  return { amount: notes.reduce((s, n) => s + n.amount, 0), label: labels.join(" · ") };
}

/** 이미 알린 쪽지(id)를 빼고 남은 것. id 없는 옛 쪽지는 그대로 */
export function unseenPointNotes(notes: PointNote[], seen: ReadonlySet<string>): PointNote[] {
  return notes.filter((n) => !n.id || !seen.has(n.id));
}
