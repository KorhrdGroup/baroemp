/**
 * 통계 화면의 이름표. 새 화면 · 새 광고 경로가 생기면 이 파일에 한 줄 추가한다.
 * DB 값은 바꾸지 않고 보여 줄 때만 한글로 바꾼다(원본 보존).
 */

// 상대 경로: node:test 로 이 파일을 직접 돌릴 때도 불러올 수 있게.
import { POINT_NAME } from "../points/labels";

/** 광고 링크 꼬리표(utm_source) → 이름. 규칙은 설계 문서 5-4 참고. */
export const CHANNEL_LABELS: Record<string, string> = {
  instagram: "인스타그램",
  naver: "네이버",
  kakao: "카카오",
  youtube: "유튜브",
  google: "구글",
  facebook: "페이스북",
  referral: "지인 소개",
  offline: "오프라인",
};

export function channelLabel(source: string | null | undefined): string {
  if (!source || source === "(direct)") return "직접 들어옴";
  return CHANNEL_LABELS[source.toLowerCase()] ?? source;
}

/** 단계마다 몇 명 남나 (DB admin_stats_funnel 의 step) */
export const FUNNEL_STEP_LABELS: Record<string, string> = {
  signup: "가입",
  assessment_started: "진단 시작",
  assessment_completed: "진단 끝까지",
  result_viewed: "결과 확인",
  consultation: "상담 신청",
};

export const SERVICE_LABELS: Record<string, string> = {
  assessment: "직업진단",
  jobs: "채용공고",
  support: "지원금",
  resume: "이력서",
};

/** 영업 정보 채움률 (DB admin_stats_fill_rates 의 item) */
export const FILL_RATE_LABELS: Record<string, { label: string; hint?: string }> = {
  training_intent: { label: "교육 의향", hint: "진단 끝 필수 2문항을 꼭 보이게" },
  age_group: { label: "나이대", hint: "가입 때 한 번 더 묻기" },
  utm: { label: "들어온 경로", hint: "광고 링크에 꼬리표 붙이기" },
  marketing: { label: "문자 수신 동의" },
};

/** 이용 패턴을 어디서 쓴 기록으로 볼지 (DB source: web / app_ios / app_android) */
export type UsageSource = "all" | "web" | "app";
export const USAGE_SOURCE_LABELS: Record<UsageSource, string> = { all: "전체", web: "웹", app: "앱" };

/**
 * 앱 출시 전에는 앱 기록이 내부 시험 사용이라 숫자 옆에 이 말을 붙인다.
 * 앱을 출시하면 null 로 바꾼다(한 곳만 고치면 화면 안내가 모두 사라진다).
 */
export const APP_PRELAUNCH_NOTE: string | null = "앱 출시 전 · 시험 사용 포함";

/** ISO 요일 1(월) ~ 7(일) 순서 */
export const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

/**
 * 화면 주소 → 이름. 아이디가 든 주소는 DB 에서 :id 로 바뀌어 온다.
 * 2026-12-03 ui_events 에 실제로 찍힌 주소 기준.
 */
const SCREEN_LABELS: Record<string, string> = {
  "/": "홈",
  "/login": "로그인",
  "/signup": "회원가입",
  "/onboarding/profile": "첫 정보 입력",
  "/jobs": "채용공고",
  "/jobs/:id": "공고 상세",
  "/assessment": "직업진단",
  "/assessment/:id": "진단 문항",
  "/assessment/ai": "AI 직업진단",
  "/assessment/result/:id": "진단 결과",
  "/benefits": "지원금찾기",
  "/benefits/result": "지원금 결과",
  "/benefits/:id": "지원금 상세",
  // /support 는 2026-12-08 부터 고객센터. 그 전 /support 기록(지원금 첫 화면)도 고객센터로 보인다.
  "/support": "고객센터",
  // 아래 둘은 2026-12-08 지원금이 /benefits 로 옮기기 전에 찍힌 주소(지금은 /benefits 로 넘어간다)
  "/support/result": "지원금 결과",
  "/support/:id": "지원금 상세",
  "/resume": "이력서",
  "/resume/new": "이력서 새로",
  "/resume/:id/edit": "이력서 쓰기",
  "/cover-letter": "자기소개서",
  "/cover-letter/:id/edit": "자기소개서 쓰기",
  "/consulting": "취업 상담",
  "/mypage": "마이페이지",
  "/mypage/account": "계정",
  "/mypage/points": POINT_NAME,
};

export function screenLabel(path: string): string {
  if (SCREEN_LABELS[path]) return SCREEN_LABELS[path];
  const first = `/${path.split("/")[1] ?? ""}`;
  return SCREEN_LABELS[first] ?? first;
}

/** "/ > /benefits > /jobs/:id" → "홈 → 지원금찾기 → 공고 상세" */
export function pathChainLabel(chain: string): string {
  return chain
    .split(" > ")
    .map((p) => screenLabel(p.trim()))
    .join(" → ");
}
