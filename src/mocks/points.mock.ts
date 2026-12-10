import "server-only";
import { cookies } from "next/headers";
import { isMockMode } from "@/lib/data/mode";
import type { AttendanceState } from "@/services/app-home.service";
import type { PointMission, PointRule, PointsSummary } from "@/services/points.service";

/*
  로컬 미리보기(Mock Mode) 전용 교육포인트 가짜 값.
  로컬에는 포인트 DB 가 없어 홈의 교육포인트 카드 · 포인트 칸 · 출석 카드와 내 교육포인트 화면이 통째로 숨는다 →
  화면 모양을 볼 수 있게 가짜 값을 준다. 운영 서버에서는 절대 쓰이지 않는다(mockPointsOn: Mock Mode 이고 운영 빌드가 아닐 때만).
  상태는 쿠키 baro-mock-points 로 고른다: 없으면 "before"(휴대폰 인증 전), "after"(인증하고 첫 포인트를 받은 뒤).
  적립 · 인증 · 출석 같은 동작은 흉내 내지 않는다(누르면 실패 안내가 뜬다).
*/

export const MOCK_POINTS_COOKIE = "baro-mock-points";

export function mockPointsOn(): boolean {
  return isMockMode() && process.env.NODE_ENV !== "production";
}

async function verified(): Promise<boolean> {
  return (await cookies()).get(MOCK_POINTS_COOKIE)?.value === "after";
}

const RULES: PointRule[] = [
  { reason: "phone_verified", label: "휴대폰 인증 (가입 축하)", amount: 10000, enabled: true },
  { reason: "profile", label: "희망조건 입력", amount: 3000, enabled: true },
  { reason: "assessment", label: "직업진단 완료", amount: 5000, enabled: true },
  { reason: "resume", label: "이력서 등록", amount: 5000, enabled: true },
  { reason: "first_apply", label: "첫 지원 보너스", amount: 3000, enabled: true },
  { reason: "apply", label: "일자리 지원", amount: 500, enabled: true },
  { reason: "attendance", label: "출석", amount: 200, enabled: true },
];

const missions = (states: PointMission["state"][]): PointMission[] =>
  RULES.map((r, i) => ({ reason: r.reason, label: r.label, amount: r.amount, state: states[i] }));

export const mockWelcomePointAmount = () => RULES[0].amount;

export const mockPointAmounts = (): Partial<Record<PointRule["reason"], number>> => Object.fromEntries(RULES.map((r) => [r.reason, r.amount]));

export async function mockPointsBadge(): Promise<{ verified: boolean; balance: number }> {
  return (await verified()) ? { verified: true, balance: 11000 } : { verified: false, balance: 0 };
}

export async function mockAttendance(): Promise<AttendanceState> {
  return (await verified())
    ? { verified: true, checkedToday: true, streak: 1, amount: 1000, firstWeek: true }
    : { verified: false, checkedToday: false, streak: 0, amount: 1000, firstWeek: true };
}

export async function mockPointsSummary(): Promise<PointsSummary> {
  const now = new Date().toISOString();
  if (!(await verified())) {
    return {
      verified: false,
      balance: 0,
      expiringSoon: 0,
      pendingIfVerified: 10000,
      pendingItems: [{ label: RULES[0].label, amount: RULES[0].amount }],
      history: [],
      rules: RULES,
      missions: missions(["todo", "todo", "todo", "todo", "todo", "repeat", "todo"]),
    };
  }
  return {
    verified: true,
    phoneTail: "1234",
    balance: 11000,
    expiringSoon: 0,
    pendingIfVerified: 0,
    pendingItems: [],
    history: [
      { id: "mock-2", amount: 1000, reason: "attendance", label: "출석", remaining: 1000, expiresAt: null, createdAt: now },
      { id: "mock-1", amount: 10000, reason: "phone_verified", label: RULES[0].label, remaining: 10000, expiresAt: null, createdAt: now },
    ],
    rules: RULES,
    missions: missions(["done", "todo", "todo", "todo", "todo", "repeat", "done"]),
  };
}
