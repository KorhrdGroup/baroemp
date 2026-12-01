-- 0083_admin_job_tree_rpc.sql
-- 관리자 > 시각화 > 공고 현황. 지금 모집 중인 공고(활성 · 마감 전)를 출처 × 직종 묶음 × 지역으로 센다.
-- 직종 묶음은 src/lib/jobs/job-category-groups.ts 의 앞자리 규칙과 같다(바꾸면 둘 다 바꾼다).
-- 서버(service role)만 부른다. 다시 실행해도 안전하게.

create or replace function public.admin_job_tree()
returns table (source text, category text, region text, n bigint)
language sql stable security definer set search_path = public
as $$
  select
    coalesce(j.external_source, 'direct') as source,
    case
      when j.job_category like '5501%' then 'care_worker'
      when j.job_category like '2311%' then 'social_worker'
      when j.job_category like '62%' then 'logistics_driver'
      when j.job_category like '02%' then 'office_admin'
      when j.job_category like '561%' or j.job_category like '702%' then 'facility_cleaning'
      when j.job_category like '531%' or j.job_category like '532%' then 'cook'
      when j.job_category like '542%' then 'security'
      when j.job_category like '304%' or j.job_category like '307%' then 'nurse_assistant'
      when j.job_category like '232%' then 'childcare'
      else 'other'
    end as category,
    coalesce(nullif(j.region, ''), 'unknown') as region,
    count(*) as n
  from public.jobs j
  -- 사이트 일자리 목록과 같은 기준(게시 중 · 활성 · 마감 전, 0077 과 같은 오늘 계산).
  where j.is_active
    and j.status = 'published'
    and (j.apply_deadline is null
         or j.apply_deadline >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
  group by 1, 2, 3;
$$;

revoke all on function public.admin_job_tree() from public, anon, authenticated;
grant execute on function public.admin_job_tree() to service_role;
