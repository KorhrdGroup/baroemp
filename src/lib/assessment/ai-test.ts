/** AI 맞춤 진단(내부 테스트) 결과의 엔진 버전. 실제 회원 화면 · 추천 · 통계에서 이 결과를 빼는 기준이다. */
export const AI_TEST_ENGINE_VERSION = "CAREER_ASSESSMENT_AI_V1";

/** Supabase .or() 조건: AI 테스트 결과가 아닌 것(예전 행은 engine_version 이 비어 있을 수 있어 null 도 포함). */
export const NOT_AI_TEST_RESULT = `engine_version.is.null,engine_version.neq.${AI_TEST_ENGINE_VERSION}`;
