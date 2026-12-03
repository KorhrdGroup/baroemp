/** 시안에 쓰는 직종. key 는 일자리 찾기의 직종 묶음과 같다. */
export const CATEGORIES = [
  { id: "all", label: "전체" },
  { id: "care_worker", label: "요양보호" },
  { id: "cook", label: "조리·주방" },
  { id: "facility_cleaning", label: "미화·시설" },
  { id: "security", label: "경비·보안" },
  { id: "logistics_driver", label: "배송·운전" },
  { id: "nurse_assistant", label: "간호조무" },
  { id: "office_admin", label: "사무·행정" },
];

/**
 * 이 일을 하려면 자격증이 있어야 하는 직종(법으로 정해진 것만). 공고 원문에 필요 자격이 거의 비어 있어 직종으로 정한다.
 * 회원이 그 자격이 있는지는 아직 모르므로 "필요하다"는 사실만 적는다(실제 사이트 job-readiness 와 같은 원칙).
 */
export const LICENSE_OF: Record<string, string> = { care_worker: "요양보호사", nurse_assistant: "간호조무사" };

export const categoryLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? "전체";

/** 시안 안의 주소. 처음 온 사람 표시(who)를 잃지 않게 한 곳에서 만든다. */
export function zzUrl(v: string, isNew: boolean, list?: Record<string, string>): string {
  const params = new URLSearchParams({ ...(isNew ? { who: "new" } : {}), ...list });
  return `/zz-home/${v}${list ? "/jobs" : ""}${params.size ? `?${params}` : ""}`;
}

/**
 * 권하는 차례: 경력이 없어도 되는 공고 → 제목이 다 보이는 공고(원문이 "..." 로 잘려 온 것은 뒤로) → 원래 순서(새로 올라온 순).
 * 홈의 맞춤 공고와 목록의 "먼저 권하는 공고"가 같은 차례를 쓴다.
 */
export function recommend<T extends { beginner: boolean; title: string }>(rows: T[]): T[] {
  const score = (r: T) => (r.beginner ? 0 : 2) + (/(\.{2,}|…)\s*$/.test(r.title) ? 1 : 0);
  return [...rows].sort((a, b) => score(a) - score(b));
}
