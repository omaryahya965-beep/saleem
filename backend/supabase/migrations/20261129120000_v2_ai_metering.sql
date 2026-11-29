-- Transformation C1 (D229–): one atomic AI metering path. Every model call reserves through ai_reserve (service role)
-- before any provider work and settles through ai_settle afterwards. Limits, in order: plan (C4), the org's own
-- lower ai_limits override, the shared demo daily cap, the per-user hourly cap. Rollback: rollbacks/….down.sql.
--
-- Counting rules (identical in ai_reserve, ai_allowance, my_usage, my_subscription and the demo cap):
--   reserved, succeeded → count against the allowance;  failed → kept for cost/diagnostics, not counted;
--   released → no provider work happened, not counted. Rows written before this migration are `succeeded`.

-- ---- 1. ai_usage columns ------------------------------------------------------------------------------------------
alter table public.ai_usage
  add column if not exists status text not null default 'succeeded',
  add column if not exists attempts int null,
  add column if not exists fallback boolean null,
  add column if not exists failure text null,
  add column if not exists duration_ms int null,
  add column if not exists tokens jsonb null,
  add column if not exists trace jsonb null,
  add column if not exists settled_at timestamptz null;
alter table public.ai_usage drop constraint if exists ai_usage_status_check;
alter table public.ai_usage add constraint ai_usage_status_check check (status in ('reserved', 'succeeded', 'failed', 'released'));
-- A reservation is written before any provider has answered.
alter table public.ai_usage alter column provider drop not null;
alter table public.ai_usage drop constraint if exists ai_usage_capability_check;
alter table public.ai_usage add constraint ai_usage_capability_check
  check (capability in ('analysis', 'ask', 'script', 'correction', 'voice', 'image', 'video', 'rule_draft', 'rule_test'));
create index if not exists ai_usage_ref_idx on public.ai_usage (ref_id, capability) where ref_id is not null;
create index if not exists ai_usage_created_idx on public.ai_usage (created_at);
create index if not exists ai_usage_reserved_idx on public.ai_usage (created_at) where status = 'reserved';

-- ---- 2. Counting helpers (service role; the public readers below wrap them with caller checks) --------------------
create or replace function public.ai_used(_capability text, _user uuid, _org uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(u.units), 0) from public.ai_usage u
  where u.capability = _capability and u.created_at >= date_trunc('month', now())
    and u.status in ('reserved', 'succeeded')
    and (case when _org is null then u.org_id is null and u.user_id = _user else u.org_id = _org end)
$$;
-- The plan's monthly limit for the subject (C4). null = no plan cap (JSON null), a missing capability = 0.
create or replace function public.ai_plan_limit(_capability text, _user uuid, _org uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select case when l is null or not (l ? _capability) then 0
              when jsonb_typeof(l->_capability) = 'null' then null
              else (l->>_capability)::integer end
  from (select (select limits from public.plans where id = public.effective_plan(_user, _org)) as l) x
$$;
-- The effective limit: the plan's, lowered (never raised) by the org's own features.ai_limits override.
create or replace function public.ai_limit(_capability text, _user uuid, _org uuid)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare _lim integer := public.ai_plan_limit(_capability, _user, _org); _ov integer;
begin
  if _org is not null then
    select (s.features->'ai_limits'->>_capability)::integer into _ov from public.org_settings s where s.org_id = _org;
    if _ov is not null and (_lim is null or _ov < _lim) then _lim := _ov; end if;
  end if;
  return _lim;
end $$;
-- Demo usage in the last 24 hours, all capabilities, every demo user (sandbox org members and individual demos).
create or replace function public.demo_ai_used_24h()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.ai_usage u
  where u.created_at >= now() - interval '24 hours' and u.status in ('reserved', 'succeeded')
    and (u.org_id in (select org_id from public.demo_sandbox_orgs)
         or u.user_id in (select m.user_id from public.org_members m join public.demo_sandbox_orgs d on d.org_id = m.org_id)
         or u.user_id in (select w.user_id from public.personal_workspaces w where w.is_demo))
$$;
revoke all on function public.ai_used(text, uuid, uuid), public.ai_plan_limit(text, uuid, uuid), public.ai_limit(text, uuid, uuid),
  public.demo_ai_used_24h() from public, anon, authenticated;
grant execute on function public.ai_used(text, uuid, uuid), public.ai_plan_limit(text, uuid, uuid), public.ai_limit(text, uuid, uuid),
  public.demo_ai_used_24h() to service_role;

-- ---- 3. ai_reserve / ai_settle (service role only) -----------------------------------------------------------------
create or replace function public.ai_reserve(
  _capability text, _user uuid, _org uuid, _ref uuid, _units numeric default 1,
  _demo_daily_cap int default 40, _hourly_cap int default 30)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare _plan_lim integer; _lim integer; _ov integer; _used numeric; _row public.ai_usage; _id bigint; _n integer;
  _units_ numeric := coalesce(_units, 1);
begin
  if _capability is null or _capability not in ('analysis', 'ask', 'script', 'correction', 'voice', 'image', 'video', 'rule_draft', 'rule_test') then
    raise exception 'code:invalid_capability' using errcode = 'P0001';
  end if;
  if _user is null and _org is null then raise exception 'code:subject_required' using errcode = 'P0001'; end if;
  if _units_ <= 0 then raise exception 'code:invalid_units' using errcode = 'P0001'; end if;

  -- One subject at a time: concurrent reservations of the same org (or personal user) are serialised, so the
  -- check-then-insert below can never overshoot the limit.
  perform pg_advisory_xact_lock(hashtext('ai_reserve'), hashtext(coalesce(_org, _user)::text));

  _lim := public.ai_limit(_capability, _user, _org);

  -- Idempotent per (ref, capability) in the current period: resumes, browser retries and provider fallbacks of the
  -- same job reuse the reservation and cost the allowance once.
  if _ref is not null then
    select * into _row from public.ai_usage u
     where u.ref_id = _ref and u.capability = _capability and u.status in ('reserved', 'succeeded')
       and u.created_at >= date_trunc('month', now())
     order by u.id desc limit 1;
    if _row.id is not null then
      _used := public.ai_used(_capability, _user, _org);
      return jsonb_build_object('ok', true, 'usage_id', _row.id, 'reused', true,
        'remaining', case when _lim is null then null else greatest(_lim - _used, 0)::int end);
    end if;
  end if;

  _used := public.ai_used(_capability, _user, _org);
  -- 1. Plan entitlement.
  _plan_lim := public.ai_plan_limit(_capability, _user, _org);
  if _plan_lim = 0 then
    return jsonb_build_object('ok', false, 'reason', 'plan_feature_missing', 'limit', 0);
  end if;
  if _plan_lim is not null and _used + _units_ > _plan_lim then
    return jsonb_build_object('ok', false, 'reason', 'quota_exceeded', 'limit', _plan_lim);
  end if;
  -- 2. The organisation's own override, only when lower than the plan.
  if _lim is not null and (_plan_lim is null or _lim < _plan_lim) and _used + _units_ > _lim then
    return jsonb_build_object('ok', false, 'reason', 'quota_exceeded', 'limit', _lim);
  end if;
  -- 3. The shared demo daily cap (DEMO_AI_DAILY_LIMIT), counted across every demo user.
  if _user is not null and public.is_demo_sandbox_user(_user) or _org in (select org_id from public.demo_sandbox_orgs) then
    perform pg_advisory_xact_lock(hashtext('ai_reserve'), hashtext('demo'));
    if public.demo_ai_used_24h() + 1 > coalesce(_demo_daily_cap, 0) then
      return jsonb_build_object('ok', false, 'reason', 'demo_quota', 'limit', coalesce(_demo_daily_cap, 0));
    end if;
  end if;
  -- 4. Hourly cap per user and capability (new reservations of any outcome).
  if _user is not null and _hourly_cap is not null then
    select count(*) into _n from public.ai_usage u
     where u.user_id = _user and u.capability = _capability and u.created_at >= now() - interval '1 hour';
    if _n >= _hourly_cap then
      return jsonb_build_object('ok', false, 'reason', 'rate_limited', 'limit', _hourly_cap);
    end if;
  end if;

  insert into public.ai_usage (org_id, user_id, capability, provider, units, ref_id, status)
  values (_org, _user, _capability, null, _units_, _ref, 'reserved') returning id into _id;
  return jsonb_build_object('ok', true, 'usage_id', _id, 'reused', false,
    'remaining', case when _lim is null then null else greatest(_lim - _used - _units_, 0)::int end);
end $$;

-- Settles a reservation. reserved → succeeded | failed | released; a later success also wins over an earlier
-- failure/release of the same reservation (a retry that worked). A succeeded row is final.
create or replace function public.ai_settle(
  _usage_id bigint, _status text, _provider text, _model text, _attempts int, _fallback boolean, _failure text,
  _duration_ms int, _tokens jsonb, _cost_usd numeric, _trace jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if _status is null or _status not in ('succeeded', 'failed', 'released') then
    raise exception 'code:invalid_status' using errcode = 'P0001';
  end if;
  update public.ai_usage set status = _status, provider = coalesce(_provider, provider), model = coalesce(_model, model),
    attempts = _attempts, fallback = _fallback, failure = left(_failure, 200), duration_ms = _duration_ms, tokens = _tokens,
    est_cost_usd = _cost_usd, trace = _trace, settled_at = now()
  where id = _usage_id
    and (status = 'reserved' or (_status = 'succeeded' and status in ('failed', 'released')));
  if not found and not exists (select 1 from public.ai_usage where id = _usage_id) then
    raise exception 'code:not_found' using errcode = 'P0001';
  end if;
end $$;

-- Reservations abandoned by a crashed function stop counting after 30 minutes (kept as failed for diagnostics).
create or replace function public.ai_release_stale()
returns integer language plpgsql security definer set search_path = '' as $$
declare _n integer;
begin
  update public.ai_usage set status = 'failed', failure = 'abandoned', settled_at = now()
   where status = 'reserved' and created_at < now() - interval '30 minutes';
  get diagnostics _n = row_count;
  return _n;
end $$;

revoke all on function public.ai_reserve(text, uuid, uuid, uuid, numeric, int, int),
  public.ai_settle(bigint, text, text, text, int, boolean, text, int, jsonb, numeric, jsonb),
  public.ai_release_stale() from public, anon, authenticated;
grant execute on function public.ai_reserve(text, uuid, uuid, uuid, numeric, int, int),
  public.ai_settle(bigint, text, text, text, int, boolean, text, int, jsonb, numeric, jsonb),
  public.ai_release_stale() to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'saleem-ai-stale';
    perform cron.schedule('saleem-ai-stale', '*/15 * * * *', 'select public.ai_release_stale()');
  end if;
end $$;

-- ---- 4. Existing readers count the same way ------------------------------------------------------------------------
-- ai_allowance keeps its signature and keys; it now answers only about the caller's own personal usage or an org
-- the caller belongs to (it was an oracle for any org or user, audit D4/L2). The service role may ask about anyone.
create or replace function public.ai_allowance(_org uuid, _capability text, _user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare _limit integer; _used numeric; _u uuid := coalesce(_user, auth.uid());
begin
  if _capability is null or _capability not in ('analysis', 'ask', 'script', 'correction', 'voice', 'image', 'video', 'rule_draft', 'rule_test') then
    raise exception 'code:invalid_capability' using errcode = 'P0001';
  end if;
  if auth.uid() is not null then
    if _org is null and _u is distinct from auth.uid() then raise exception 'code:forbidden' using errcode = '42501'; end if;
    if _org is not null and not exists (select 1 from public.org_members m where m.org_id = _org and m.user_id = auth.uid() and m.access_status = 'active') then
      raise exception 'code:forbidden' using errcode = '42501';
    end if;
  end if;
  _limit := public.ai_limit(_capability, _u, _org);
  _used := public.ai_used(_capability, _u, _org);
  return jsonb_build_object('ok', _limit is null or _used < _limit, 'used', _used::int, 'limit', _limit, 'capability', _capability,
    'plan', public.effective_plan(_u, _org));
end $$;
revoke all on function public.ai_allowance(uuid, text, uuid) from public, anon;
grant execute on function public.ai_allowance(uuid, text, uuid) to authenticated, service_role;

create or replace function public.set_ai_limit(_org uuid, _capability text, _limit integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _capability not in ('analysis', 'ask', 'script', 'correction', 'voice', 'image', 'video', 'rule_draft', 'rule_test') or _limit < 0 or _limit > 100000 then
    raise exception 'code:invalid_limit' using errcode = 'P0001';
  end if;
  insert into public.org_settings (org_id, features) values (_org, jsonb_build_object('ai_limits', jsonb_build_object(_capability, _limit)))
  on conflict (org_id) do update set features = coalesce(public.org_settings.features, '{}'::jsonb)
    || jsonb_build_object('ai_limits', coalesce(public.org_settings.features->'ai_limits', '{}'::jsonb) || jsonb_build_object(_capability, _limit));
end $$;
revoke all on function public.set_ai_limit(uuid, text, integer) from public, anon;
grant execute on function public.set_ai_limit(uuid, text, integer) to authenticated;

-- my_usage keeps its keys. It now reports the personal plan (C4) and the personal analysis allowance, counted like
-- ai_reserve. orgs_allowed is true: any signed-in user may create an organisation (team trial).
create or replace function public.my_usage()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'plan', p.id, 'plan_name_ar', p.name_ar, 'plan_name_en', p.name_en,
    'monthly_checks', public.ai_limit('analysis', auth.uid(), null), 'max_batch', p.max_batch, 'orgs_allowed', true,
    'used', public.ai_used('analysis', auth.uid(), null)::int,
    'period_start', date_trunc('month', now()),
    'period_end', date_trunc('month', now()) + interval '1 month'
  )
  from public.plans p
  where auth.uid() is not null and p.id = public.effective_plan(auth.uid(), null)
$$;
revoke all on function public.my_usage() from public, anon;
grant execute on function public.my_usage() to authenticated;

-- The legacy demo counter (still read by functions that have not moved to ai_reserve) ignores failed/released rows.
create or replace function public.demo_ai_runs_today()
returns integer language sql stable security definer set search_path = '' as $$
  select (
    (select count(*) from public.analysis_runs r join public.submissions s on s.id = r.submission_id
       where r.started_at >= now() - interval '24 hours' and public.is_demo_sandbox_user(s.user_id))
    + (select count(*) from public.correction_jobs j
       where j.updated_at >= now() - interval '24 hours' and j.attempts > 0
         and (j.org_id in (select org_id from public.demo_sandbox_orgs) or public.is_demo_sandbox_user(j.created_by)))
    + (select count(*) from public.ai_usage u
       where u.created_at >= now() - interval '24 hours' and u.capability in ('script', 'ask')
         and u.status in ('reserved', 'succeeded') and public.is_demo_sandbox_user(u.user_id))
  )::int
$$;
revoke all on function public.demo_ai_runs_today() from public, anon, authenticated;
grant execute on function public.demo_ai_runs_today() to service_role;
