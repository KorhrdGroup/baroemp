# AI 맞춤 직업진단 (내부 테스트) 설계

- 날짜: 2026-12-01 · 상태: 승인(B안) · 범위: 로컬 내부 테스트, 운영 배포 안 함
- 목적: 사람마다 맞춤 질문을 던지는 진단이 기존 28문항 진단보다 나은지 비교해 본다.

## 흐름
1. `/assessment/ai` (관리자만, 메뉴에 링크 없음)
2. 고정 5문항 — 기존 진단 문항을 그대로 쓴다(같은 선택지 · 같은 채점):
   연령대(order 0) · 희망 근무 지역(3) · 가장 오래 일한 분야(6) · 희망 근무 형태(5) · 보유 자격증(11)
3. AI 후속 객관식 `AI_FOLLOWUP_COUNT`(기본 8)문항을 한 번에 만든다(Claude Sonnet, 구조화 출력).
   - 선택지마다 scoreMap(1~5, 기존 척도 문항과 같은 범위): 기존 성향 점수(`people_interaction, care_orientation, administrative_skill,
     physical_activity, stress_response, teamwork, teaching_orientation, aesthetic_skill, schedule_flexibility,
     education_willingness` 등) 중 1~3개.
   - 서버 검증: 모르는 점수 이름 · 범위 밖 값 제거, 선택지 2~5개, 모자라면 기존 성향 · 조건 문항(order 12~27)으로 채움.
   - AI 키 없음 · 실패 → 기존 문항으로 대신(진단이 끊기지 않게).
4. 완료 → 고정 + AI 문항 · 답을 기존 `buildAssessmentResult`(채점 · 직업 매칭)에 그대로 넣는다.
   - 요약(summary)은 AI가 한두 문장으로 쓴다(실패 시 기존 문장).
   - engineVersion `CAREER_ASSESSMENT_AI_V1` 로 저장 → 기존 결과 화면 `/assessment/result/[sessionId]` 로 이동.

## 하지 않는 것(테스트라서)
- 회원 CareerProfile · 관심 직업 · 매칭 결과에 반영하지 않는다.
- 결과 행은 저장하지만(결과 화면용) engine_version 으로 구분해, 결과 목록 조회(마이 · 지난 결과 · 진단 맞춤 공고 ·
  리드 점수 · 관리자 통계)에서 기본으로 뺀다(`AssessmentResultFilter.includeAiTest`, `src/lib/assessment/ai-test.ts`).
- 답변 표(assessment_answers)에 저장하지 않는다(AI 문항은 문항 표에 없음). 대신 활동 기록에 질문 · 답을 남긴다.

## 비교용 기록
- `assessment_ai_started`, `assessment_ai_followups_generated`(질문 · 출처 ai/fallback · 걸린 시간), `assessment_ai_completed`(결과 상위 직업 · 점수).
