/** 화면 이동 · 버튼 누름 · 알림 열기 기록 한 건 (ui_events 표). */
export interface UiEvent {
  id: string;
  eventType: "screen_viewed" | "ui_clicked" | "push_opened";
  path?: string;
  fromPath?: string;
  target?: string;
  label?: string;
  zone?: string;
  source: string;
  occurredAt: string;
}
