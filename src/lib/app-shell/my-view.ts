/*
  앱 마이(확정안 my.tsx MyHome, 12/8 2차) 화면에 쓰는 순수 계산. 서버 · 화면 어디서나 부를 수 있게 바깥 모듈을 가져오지 않는다.
  테스트: my-view.test.ts (node --import tsx --test)
*/

/** 상담 신청 상태(consultation_requests.status, 0091 check 제약) → 회원에게 보일 말과 색. null 이면 회원 목록에서 뺀다 */
export interface ConsultStatusView {
  label: string;
  /** active = 진행 중(파랑 칩), done = 끝남(회색 칩) */
  tone: "active" | "done";
}

const CONSULT_STATUS_VIEW: Record<string, ConsultStatusView | null> = {
  new: { label: "연락 기다리는 중", tone: "active" },
  contacted: { label: "연락드렸어요", tone: "active" },
  scheduled: { label: "상담 일정 잡힘", tone: "active" },
  done: { label: "상담 완료", tone: "done" },
  cancelled: { label: "취소됨", tone: "done" },
  // 관리자가 장난 · 스팸으로 표시한 신청은 회원 목록에 보이지 않는다(관리자 내부 분류라 회원에게 알릴 말이 아니다)
  spam: null,
};

/** 모르는 상태 값은 처음 상태(연락 기다리는 중)로 본다(관리자 조회 isConsultationStatus 와 같은 기본값) */
export function consultStatusView(status: string): ConsultStatusView | null {
  return Object.hasOwn(CONSULT_STATUS_VIEW, status) ? CONSULT_STATUS_VIEW[status] : CONSULT_STATUS_VIEW.new;
}

/** ISO 시각 → 한국 날짜 "12.03"(확정안 consulting.tsx today() 와 같은 두 자리, 12/9). 서버는 UTC 라 그대로 자르면 아침 9시 전이 하루 앞 날짜가 된다 */
export function kstMonthDay(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  const two = (v: number) => String(v).padStart(2, "0");
  return `${two(d.getUTCMonth() + 1)}.${two(d.getUTCDate())}`;
}

/** 인사 아래 한 줄 "카카오로 로그인했어요". 소셜이 아니면 null(줄을 그리지 않는다) */
export function loginMethodText(provider: "kakao" | "naver" | "apple" | undefined): string | null {
  if (provider === "kakao") return "카카오로 로그인했어요";
  if (provider === "naver") return "네이버로 로그인했어요";
  if (provider === "apple") return "Apple로 로그인했어요";
  return null;
}

/** 설정 "로그인 방식" 값. 소셜이 아니면 이메일(아이디 · 비밀번호) 회원 */
export function loginMethodName(provider: "kakao" | "naver" | "apple" | undefined): string {
  if (provider === "kakao") return "카카오";
  if (provider === "naver") return "네이버";
  if (provider === "apple") return "Apple";
  return "이메일";
}
