-- Rollback of 20261129120000_v2_ai_metering.sql (D210). Generated from a catalog diff on the isolated stack (master schema + this
-- migration) and verified: master + all pending migrations + every rollback in reverse = master's schema.
-- Run the rollbacks newest first, each in one transaction. Data written into objects this migration added
-- (new tables, new columns) is dropped with them; take the backup first (RELEASE_PLAN.md §1).
-- WARNING: column changed (restore by hand): public.ai_usage.provider
begin;
-- Manual (coordinator): parts a catalog diff cannot see (data, cron, a changed column).
select cron.unschedule(jobid) from cron.job where jobname = 'saleem-ai-stale';
-- ai_usage.provider was made nullable (reservations before any provider answered); restore NOT NULL.
update public.ai_usage set provider = 'none' where provider is null;
alter table public.ai_usage alter column provider set not null;
alter table public.ai_usage drop constraint if exists "ai_usage_status_check";
drop function if exists public.ai_plan_limit(text,uuid,uuid);
drop function if exists public.ai_limit(text,uuid,uuid);
drop function if exists public.demo_ai_used_24h();
drop function if exists public.ai_reserve(text,uuid,uuid,uuid,numeric,integer,integer);
drop function if exists public.ai_settle(bigint,text,text,text,integer,boolean,text,integer,jsonb,numeric,jsonb);
drop function if exists public.ai_release_stale();
drop function if exists public.ai_used(text,uuid,uuid);
CREATE OR REPLACE FUNCTION public.demo_ai_runs_today()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (
    (select count(*) from public.analysis_runs r join public.submissions s on s.id = r.submission_id
       where r.started_at >= now() - interval '24 hours' and public.is_demo_sandbox_user(s.user_id))
    + (select count(*) from public.correction_jobs j
       where j.updated_at >= now() - interval '24 hours' and j.attempts > 0
         and (j.org_id in (select org_id from public.demo_sandbox_orgs) or public.is_demo_sandbox_user(j.created_by)))
    + (select count(*) from public.ai_usage u
       where u.created_at >= now() - interval '24 hours' and u.capability in ('script', 'ask')
         and public.is_demo_sandbox_user(u.user_id))
  )::int
$function$;
CREATE OR REPLACE FUNCTION public.ai_allowance(_org uuid, _capability text, _user uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare _limit integer; _used integer; _u uuid := coalesce(_user, auth.uid()); _f jsonb;
begin
  if _capability not in ('analysis', 'script', 'correction', 'voice', 'image', 'video', 'ask') then
    raise exception 'code:invalid_capability' using errcode = 'P0001';
  end if;
  if _org is null then
    -- Personal workspace: modest defaults; generated media has no configured provider.
    _limit := case _capability when 'analysis' then 30 when 'script' then 20 when 'correction' then 20
                               when 'voice' then 60 when 'ask' then 60 else 0 end;
  else
    select features into _f from public.org_settings where org_id = _org;
    _limit := coalesce((_f->'ai_limits'->>_capability)::integer,
      case _capability when 'script' then 60 when 'correction' then 30 when 'voice' then 60 when 'analysis' then 200
                       when 'ask' then 300 else 0 end);
  end if;
  select count(*) into _used from public.ai_usage
  where capability = _capability and created_at >= date_trunc('month', now())
    and (case when _org is null then org_id is null and user_id = _u else org_id = _org end);
  return jsonb_build_object('ok', _used < _limit, 'used', _used, 'limit', _limit, 'capability', _capability);
end $function$;
CREATE OR REPLACE FUNCTION public.set_ai_limit(_org uuid, _capability text, _limit integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _capability not in ('analysis', 'script', 'correction', 'voice', 'image', 'video', 'ask') or _limit < 0 or _limit > 100000 then
    raise exception 'code:invalid_limit' using errcode = 'P0001';
  end if;
  insert into public.org_settings (org_id, features) values (_org, jsonb_build_object('ai_limits', jsonb_build_object(_capability, _limit)))
  on conflict (org_id) do update set features = coalesce(public.org_settings.features, '{}'::jsonb)
    || jsonb_build_object('ai_limits', coalesce(public.org_settings.features->'ai_limits', '{}'::jsonb) || jsonb_build_object(_capability, _limit));
end $function$;
CREATE OR REPLACE FUNCTION public.my_usage()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'plan', p.id, 'plan_name_ar', p.name_ar, 'plan_name_en', p.name_en,
    'monthly_checks', p.monthly_checks, 'max_batch', p.max_batch, 'orgs_allowed', p.orgs_allowed,
    'used', (select count(*) from public.submissions s where s.user_id = auth.uid() and s.created_at >= date_trunc('month', now())),
    'period_start', date_trunc('month', now()),
    'period_end', date_trunc('month', now()) + interval '1 month'
  )
  from public.profiles pr join public.plans p on p.id = pr.plan_id
  where pr.id = auth.uid()
$function$;
revoke all on function public.my_usage() from public, anon, authenticated, service_role;
grant execute on function public.my_usage() to public;
grant execute on function public.my_usage() to anon;
grant execute on function public.my_usage() to authenticated;
grant execute on function public.my_usage() to service_role;
alter table public.ai_usage drop constraint if exists "ai_usage_capability_check";
alter table public.ai_usage add constraint "ai_usage_capability_check" CHECK ((capability = ANY (ARRAY['analysis'::text, 'script'::text, 'correction'::text, 'voice'::text, 'image'::text, 'video'::text, 'ask'::text]))) not valid;
drop index if exists public.ai_usage_created_idx;
drop index if exists public.ai_usage_reserved_idx;
drop index if exists public.ai_usage_ref_idx;
alter table public.ai_usage drop column if exists "fallback";
alter table public.ai_usage drop column if exists "duration_ms";
alter table public.ai_usage drop column if exists "attempts";
alter table public.ai_usage drop column if exists "settled_at";
alter table public.ai_usage drop column if exists "trace";
alter table public.ai_usage drop column if exists "status";
alter table public.ai_usage drop column if exists "failure";
alter table public.ai_usage drop column if exists "tokens";
commit;
