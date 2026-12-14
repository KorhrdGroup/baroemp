-- 직업진단 "근무 형태" 보기 글자: 파트타임 → 시간제(화면의 다른 곳과 같은 말). 값(part_time) · 점수는 그대로.
update public.assessment_options
set option_text = '시간제'
where id = '7120ef42-3f85-9447-937a-f0bb80e4cdf9' and option_text = '파트타임';
