import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth/session";

/*
  관리자 통계 > 한눈에 보기 > 회원 여정 트리.
  회원마다 "가장 멀리 간 단계" 하나로 묶는다: 상담 신청 > 공고 지원 > 이력서 작성 > 직업진단 완료 > 가입만.
  (단계가 꼭 순서대로 일어나진 않아서, 한 일은 줄마다 배지로 따로 보여 준다.)
  탈퇴한 회원은 계정이 지워져 이름이 없으므로 건수만 센다(활동 기록의 account_withdrawn).
*/

export type JourneyStage = "consulted" | "applied" | "resume" | "assessed" | "joined";
export type JourneyChannel = "web" | "app_ios" | "app_android";
export type JourneyLogin = "kakao" | "naver" | "apple" | "email";

export const JOURNEY_STAGES: { key: JourneyStage; label: string }[] = [
  { key: "joined", label: "가입만 함" },
  { key: "assessed", label: "직업진단 완료" },
  { key: "resume", label: "이력서 작성" },
  { key: "applied", label: "공고 지원" },
  { key: "consulted", label: "상담 신청" },
];

export interface JourneyMember {
  id: string;
  name: string;
  stage: JourneyStage;
  did: { assessed: boolean; resume: boolean; applied: boolean; consulted: boolean; push: boolean };
  login: JourneyLogin;
  channel: JourneyChannel;
  joinedAt: string;
  lastActiveAt?: string;
}

export interface MemberJourney {
  members: JourneyMember[];
  withdrawnCount: number;
  generatedAt: string;
}

function loginOf(email: string | undefined): JourneyLogin {
  const e = email ?? "";
  if (e.endsWith("@social.baroemp.app")) {
    if (e.startsWith("kk")) return "kakao";
    if (e.startsWith("nv")) return "naver";
    if (e.startsWith("ap")) return "apple";
  }
  return "email";
}

interface JourneyRow {
  id: string;
  name: string | null;
  created_at: string;
  last_active_at: string | null;
  email: string | null;
  assessed: boolean;
  has_resume: boolean;
  applied: boolean;
  consulted: boolean;
  push_platform: string | null;
  last_source: string | null;
}

const PAGE = 1000;

export async function getMemberJourney(): Promise<MemberJourney> {
  // 회원 명단이 실리는 화면이라 레이아웃과 별도로 여기서도 관리자인지 다시 본다.
  const viewer = await requireAdmin();
  if (!viewer) throw new Error("관리자만 볼 수 있습니다.");
  const admin = createAdminSupabaseClient();
  if (!admin) throw new Error("관리자 DB 연결이 없습니다.");

  // 회원별 집계는 DB 함수(0102 admin_member_journey)가 한 번에 한다. 1000줄씩 나눠 받는다.
  const rows: JourneyRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin.rpc("admin_member_journey").range(from, from + PAGE - 1);
    if (error) throw new Error(`회원 여정 집계 실패: ${error.message}`);
    rows.push(...((data ?? []) as JourneyRow[]));
    if (!data || data.length < PAGE) break;
  }

  const withdrawn = await admin.from("activity_events").select("id", { count: "exact", head: true }).eq("event_type", "account_withdrawn");
  if (withdrawn.error) throw new Error(`탈퇴 집계 실패: ${withdrawn.error.message}`);

  const members: JourneyMember[] = rows.map((r) => {
    const did = { assessed: r.assessed, resume: r.has_resume, applied: r.applied, consulted: r.consulted, push: Boolean(r.push_platform) };
    const stage: JourneyStage = did.consulted
      ? "consulted"
      : did.applied
        ? "applied"
        : did.resume
          ? "resume"
          : did.assessed
            ? "assessed"
            : "joined";
    // 앱 기기 등록(푸시)이 있으면 앱 회원, 없으면 최근 화면 기록의 출처, 그것도 없으면 웹.
    const channel: JourneyChannel =
      r.push_platform === "ios"
        ? "app_ios"
        : r.push_platform === "android"
          ? "app_android"
          : r.last_source === "app_ios" || r.last_source === "app_android"
            ? r.last_source
            : "web";
    return {
      id: r.id,
      name: r.name?.trim() || "(이름 없음)",
      stage,
      did,
      login: loginOf(r.email ?? undefined),
      channel,
      // DB 시각(소수점 6자리 · +00:00)을 어느 브라우저든 읽는 모양으로 바꿔 넘긴다.
      joinedAt: new Date(r.created_at).toISOString(),
      lastActiveAt: r.last_active_at ? new Date(r.last_active_at).toISOString() : undefined,
    };
  });

  return { members, withdrawnCount: withdrawn.count ?? 0, generatedAt: new Date().toISOString() };
}
