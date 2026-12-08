/*
  앱 홈 공고 한 줄에 쓰는 값 만들기(확정안 data.ts toRow · parts.tsx JobItem 을 옮김, 12/8). 화면 조각 없이 값만 다뤄 시험할 수 있게 따로 둔다.
  - 근무 요일 · 시간: 공고 원문(work_days · work_hours)에서 읽는다. 시각을 못 읽으면 시간은 비운다(원문 문장을 그대로 늘어놓지 않는다)
  - 꼬리표: 경력 무관 · 근무 형태 · 공공 일자리 · 자격 필요
*/

/** 원문 근무시간에서 첫 시각 둘을 읽어 "09:00~18:00"으로. "(오전) 9시 00분 ~ (오후) 6시 00분", "09:00 ~ 18:00" 두 꼴. 못 읽으면 "" */
export function readWorkHours(text?: string | null): string {
  if (!text) return "";
  const ko = [...text.matchAll(/\((오전|오후|정오)\)\s*(\d{1,2})시\s*(?:(\d{1,2})분)?/g)].map(([, ap, h, m]) => {
    const hour = (Number(h) % 12) + (ap === "오후" || ap === "정오" ? 12 : 0);
    return hour * 60 + Number(m ?? 0);
  });
  const num = [...text.matchAll(/(\d{1,2}):(\d{2})/g)].map(([, h, m]) => Number(h) * 60 + Number(m));
  const [start, end] = ko.length >= 2 ? ko : num;
  if (start === undefined || end === undefined) return "";
  const fmt = (t: number) => `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  const overnight = end <= start;
  return `${fmt(start)}~${overnight ? "다음 날 " : ""}${fmt(end)}`;
}

/** 원문 근무 요일 "주5일근무" → "주5일" */
export function readWorkDays(text?: string | null): string {
  return text?.replace("근무", "").trim() ?? "";
}

/** 근무 요일 · 시간 한 줄. 둘 다 없으면 "" */
export function workTimeText(days: string, hours: string): string {
  return [days, hours].filter(Boolean).join(" · ");
}

/** 공공 일자리. 정부 · 지자체 채용 데이터를 합치기 전까지는 기관 이름으로 가린다(확정안과 같은 기준) */
const PUBLIC_ORG = /(시청|구청|군청|도청|행정복지센터|주민센터|공단|복지관|교육청|보건소|도서관|의회|진흥원|시립|구립|도립|국립)/;
export function isPublicEmployer(companyName: string): boolean {
  return PUBLIC_ORG.test(companyName) && !/학원/.test(companyName);
}

/**
 * 이 일을 하려면 자격증이 있어야 하는 직종(법으로 정해진 것만, 확정안 categories.ts LICENSE_OF). 워크넷 직종코드 앞자리로 본다
 * 회원이 그 자격이 있는지는 몰라 "필요하다"는 사실만 적는다.
 * 확정안은 간호조무사를 묶음(304 · 307)으로 봤지만, 실제 직종코드에서 간호조무사는 3075 하나뿐이다
 * (304x 는 간호사 · 보건교사, 307x 에는 응급구조사 · 안경사 · 산후조리 도우미 등이 섞여 있다. 12/8 리뷰).
 */
const LICENSE_BY_PREFIX: [string, string][] = [
  ["5501", "요양보호사"],
  ["3075", "간호조무사"],
];
export function requiredLicense(jobCategory: string): string | null {
  return LICENSE_BY_PREFIX.find(([prefix]) => jobCategory.startsWith(prefix))?.[1] ?? null;
}

/** 공고 줄 꼬리표: 경력 무관 · 근무 형태 · 공공 일자리 · ○○ 자격 필요(확정안 JobItem 차례) */
export function jobTags(input: { beginner: boolean; workTypeLabel: string; companyName: string; jobCategory: string }): string[] {
  const license = requiredLicense(input.jobCategory);
  return [
    input.beginner ? "경력 무관" : "",
    input.workTypeLabel && input.workTypeLabel !== "-" ? input.workTypeLabel : "",
    isPublicEmployer(input.companyName) ? "공공 일자리" : "",
    license ? `${license} 자격 필요` : "",
  ].filter(Boolean);
}
