export interface SmsProvider {
  getProviderName(): string;
  sendVerificationCode(phone: string, code: string): Promise<void>;
  /** 운영자 알림 등 일반 안내 문자. 길면(90바이트 넘음) 장문(LMS)으로 보낸다. */
  sendText(phone: string, content: string): Promise<void>;
}
