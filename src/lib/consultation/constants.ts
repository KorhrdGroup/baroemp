/**
 * 상담 신청 상태 · 채널 이름. 서버(관리자 조회)와 화면(상태 선택 · 활동 타임라인)이 함께 쓴다.
 * 서버 전용 코드가 없어야 화면 컴포넌트에서도 가져다 쓸 수 있다. 값을 더하면 0091 의 check 제약도 함께 고친다.
 */
export const CONSULTATION_STATUSES = ["new", "contacted", "scheduled", "done", "cancelled", "spam"] as const;
export type ConsultationRequestStatus = (typeof CONSULTATION_STATUSES)[number];

export const CONSULTATION_STATUS_LABELS: Record<ConsultationRequestStatus, string> = {
  new: "새 신청",
  contacted: "연락함",
  scheduled: "일정 잡음",
  done: "상담 완료",
  cancelled: "취소",
  spam: "장난 · 스팸",
};

export const CONSULTATION_CHANNEL_LABELS: Record<string, string> = {
  phone: "전화",
  video: "화상",
  in_person: "방문",
  chat: "채팅",
};

export function isConsultationStatus(value: string): value is ConsultationRequestStatus {
  return (CONSULTATION_STATUSES as readonly string[]).includes(value);
}
