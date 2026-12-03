import type { ISODateString } from "./common";

/**
 * Consultation: 1:1 취업컨설팅 상담 도메인.
 */
export type ConsultationChannel = "phone" | "video" | "in_person" | "chat";

export type ConsultationStatus =
  | "requested"
  | "scheduled"
  | "completed"
  | "cancelled"
  | "no_show";

export interface Consultation {
  id: string;
  userId: string;
  channel: ConsultationChannel;
  status: ConsultationStatus;

  requestedTopic?: string;
  preferredAt?: ISODateString;
  scheduledAt?: ISODateString;
  completedAt?: ISODateString;

  /** 상담 신청 표(consultation_requests)의 처리 상태 원래 값(new · contacted …). 화면 표시용. */
  requestStatus?: string;

  assignedConsultantName?: string;
  memo?: string;

  createdAt: ISODateString;
  updatedAt: ISODateString;
}
