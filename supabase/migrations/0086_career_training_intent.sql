-- 0086_career_training_intent.sql
-- 업셀링 분류: AI 직업진단 필수 문항 "교육 · 자격 준비 의향"의 단계(education_willingness 는 참여 여부 true/false 만 담는다).
-- high = 교육받아서라도 원하는 일 · short = 짧은 교육이면 가능 · none = 교육 없이 바로 취업. 다시 실행해도 안전하게.
alter table public.career_profiles add column if not exists training_intent text;
alter table public.career_profiles drop constraint if exists career_profiles_training_intent_check;
alter table public.career_profiles
  add constraint career_profiles_training_intent_check check (training_intent is null or training_intent in ('high', 'short', 'none'));
