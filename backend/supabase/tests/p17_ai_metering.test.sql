-- Transformation C1: atomic AI metering. Limit edge, idempotent reuse per (ref, capability), counting rules
-- (failed/released do not count), plan limit, an org override lower than the plan, the demo cap, the hourly cap,
-- reader consistency (ai_allowance, my_usage, my_subscription) and service-role-only grants. True concurrency is
-- exercised outside pgTAP (parallel sessions; docs/transformation/notes/db.md); here the advisory lock is asserted.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

insert into auth.users (id, email) values
  ('17000000-0000-0000-0000-000000000001', 'free@meter.test'), ('17000000-0000-0000-0000-000000000002', 'owner@meter.test'),
  ('17000000-0000-0000-0000-000000000003', 'demo@meter.test'), ('17000000-0000-0000-0000-000000000004', 'outsider@meter.test'),
  ('17000000-0000-0000-0000-000000000005', 'creator@meter.test');
update public.profiles set plan_id = 'free' where id::text like '17000000-%';
update public.profiles set plan_id = 'creator' where id = '17000000-0000-0000-0000-000000000005';
insert into public.organizations (id, name, created_by) values
  ('27000000-0000-0000-0000-000000000001', 'Meter Org', '17000000-0000-0000-0000-000000000002'),
  ('27000000-0000-0000-0000-000000000002', 'Meter Sandbox', '17000000-0000-0000-0000-000000000003');
insert into public.org_members (org_id, user_id, role) values
  ('27000000-0000-0000-0000-000000000001', '17000000-0000-0000-0000-000000000002', 'owner'),
  ('27000000-0000-0000-0000-000000000002', '17000000-0000-0000-0000-000000000003', 'creator');
insert into public.demo_sandbox_orgs (org_id) values ('27000000-0000-0000-0000-000000000002');

create or replace function pg_temp.as_user(_u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', _u, true), set_config('request.jwt.claim.role', 'authenticated', true)
$$;
create or replace function pg_temp.expect_error(_sql text, _code text) returns void language plpgsql as $$
begin
  execute _sql;
  raise exception 'expected % but the statement succeeded: %', _code, _sql;
exception when others then
  if sqlerrm not like '%' || _code || '%' then raise exception 'expected %, got %: %', _code, sqlerrm, _sql; end if;
end $$;

do $$
declare r jsonb; r2 jsonb; _base int := public.demo_ai_used_24h(); _ref uuid := gen_random_uuid(); i int; _u bigint;
  free_u uuid := '17000000-0000-0000-0000-000000000001'; org uuid := '27000000-0000-0000-0000-000000000001';
  owner_u uuid := '17000000-0000-0000-0000-000000000002'; demo_u uuid := '17000000-0000-0000-0000-000000000003';
begin
  -- Plan limit edge (free: 5 analyses a month): five reservations succeed, the sixth is refused.
  for i in 1..5 loop
    r := public.ai_reserve('analysis', free_u, null, gen_random_uuid());
    if not (r->>'ok')::boolean then raise exception 'reservation % refused: %', i, r; end if;
  end loop;
  if (r->>'remaining')::int <> 0 then raise exception 'remaining after 5: %', r; end if;
  r := public.ai_reserve('analysis', free_u, null, gen_random_uuid());
  if (r->>'ok')::boolean or r->>'reason' <> 'quota_exceeded' or (r->>'limit')::int <> 5 then raise exception 'sixth: %', r; end if;
  -- Failed and released rows do not count: settle two as failed/released and two more fit.
  select id into _u from public.ai_usage where user_id = free_u and status = 'reserved' order by id limit 1;
  perform public.ai_settle(_u, 'failed', 'gemini', 'm', 2, false, 'timeout', 100, null, null, '[]');
  select id into _u from public.ai_usage where user_id = free_u and status = 'reserved' order by id limit 1;
  perform public.ai_settle(_u, 'released', null, null, 0, false, null, 0, null, null, null);
  if (public.ai_reserve('analysis', free_u, null, gen_random_uuid())->>'ok')::boolean is not true then raise exception 'failed row still counts'; end if;
  if (public.ai_reserve('analysis', free_u, null, gen_random_uuid())->>'ok')::boolean is not true then raise exception 'released row still counts'; end if;
  if (public.ai_reserve('analysis', free_u, null, gen_random_uuid())->>'ok')::boolean then raise exception 'limit not enforced after settling'; end if;
  -- A failed row keeps its diagnostics; a succeeded row is final; a late success wins over a failure.
  if (select failure from public.ai_usage where status = 'failed' and user_id = free_u) <> 'timeout' then raise exception 'failure kept'; end if;
  select id into _u from public.ai_usage where user_id = free_u and status = 'reserved' order by id limit 1;
  perform public.ai_settle(_u, 'succeeded', 'openai', 'gpt', 2, true, null, 900, '{"input": 10, "output": 5}', null, '[{"provider":"gemini","ok":false},{"provider":"openai","ok":true}]');
  perform public.ai_settle(_u, 'failed', 'x', 'x', 1, false, 'late', 1, null, null, null);
  if (select status from public.ai_usage where id = _u) <> 'succeeded' then raise exception 'succeeded row changed'; end if;
  if (select est_cost_usd from public.ai_usage where id = _u) is not null then raise exception 'unknown cost must stay null'; end if;
  if (select fallback from public.ai_usage where id = _u) is not true then raise exception 'fallback recorded'; end if;
  perform pg_temp.expect_error($q$select public.ai_settle(-1, 'succeeded', null, null, 0, false, null, 0, null, null, null)$q$, 'code:not_found');
  perform pg_temp.expect_error($q$select public.ai_settle(1, 'done', null, null, 0, false, null, 0, null, null, null)$q$, 'code:invalid_status');
  perform pg_temp.expect_error($q$select public.ai_reserve('teleport', null, null, null)$q$, 'code:invalid_capability');
  perform pg_temp.expect_error($q$select public.ai_reserve('ask', null, null, null)$q$, 'code:subject_required');

  -- Idempotent per (ref, capability): the same job reserves once; another capability of the same ref is separate.
  r := public.ai_reserve('ask', owner_u, null, _ref);
  r2 := public.ai_reserve('ask', owner_u, null, _ref);
  if (r2->>'reused')::boolean is not true or r2->>'usage_id' <> r->>'usage_id' then raise exception 'reuse: % %', r, r2; end if;
  if (select count(*) from public.ai_usage where ref_id = _ref) <> 1 then raise exception 'reuse inserted a row'; end if;
  if (public.ai_reserve('script', owner_u, null, _ref)->>'reused')::boolean then raise exception 'other capability reused'; end if;
  -- After a failure the next attempt is a new reservation (the failed one did not count).
  perform public.ai_settle((r->>'usage_id')::bigint, 'failed', 'gemini', 'm', 3, false, 'overloaded', 10, null, null, null);
  r2 := public.ai_reserve('ask', owner_u, null, _ref);
  if (r2->>'reused')::boolean or r2->>'usage_id' = r->>'usage_id' then raise exception 'retry after failure: %', r2; end if;

  -- Organisation: plan limit (team trial on creation: 100 scripts) and an override lower than the plan.
  if public.effective_plan(null, org) <> 'team' then raise exception 'org trial plan %', public.effective_plan(null, org); end if;
  if public.ai_limit('script', owner_u, org) <> 100 then raise exception 'team script limit'; end if;
  insert into public.org_settings (org_id, features) values (org, '{"ai_limits": {"script": 2, "analysis": 100000}}')
  on conflict (org_id) do update set features = excluded.features;
  if public.ai_limit('script', owner_u, org) <> 2 then raise exception 'override lower than plan applies'; end if;
  if public.ai_limit('analysis', owner_u, org) <> 300 then raise exception 'override higher than plan is ignored'; end if;
  perform public.ai_reserve('script', owner_u, org, gen_random_uuid());
  perform public.ai_reserve('script', owner_u, org, gen_random_uuid());
  r := public.ai_reserve('script', owner_u, org, gen_random_uuid());
  if r->>'reason' <> 'quota_exceeded' or (r->>'limit')::int <> 2 then raise exception 'override refusal: %', r; end if;
  -- A capability the plan does not include (rule drafting on a personal free plan).
  r := public.ai_reserve('rule_draft', free_u, null, null);
  if r->>'reason' <> 'plan_feature_missing' then raise exception 'plan feature: %', r; end if;
  if (public.ai_reserve('image', owner_u, org, null))->>'reason' <> 'plan_feature_missing' then raise exception 'no image provider'; end if;

  -- Demo cap: shared across demo users (other demo usage in the database is the baseline); 0 refuses every demo call.
  r := public.ai_reserve('ask', demo_u, null, null, 1, 0);
  if r->>'reason' <> 'demo_quota' or (r->>'limit')::int <> 0 then raise exception 'demo cap 0: %', r; end if;
  if (public.ai_reserve('ask', demo_u, null, null, 1, _base + 2)->>'ok')::boolean is not true then raise exception 'demo 1'; end if;
  if (public.ai_reserve('analysis', null, '27000000-0000-0000-0000-000000000002', null, 1, _base + 2)->>'ok')::boolean is not true then raise exception 'demo 2'; end if;
  r := public.ai_reserve('ask', demo_u, null, null, 1, _base + 2);
  if r->>'reason' <> 'demo_quota' then raise exception 'demo cap 2: %', r; end if;
  if (public.ai_reserve('ask', owner_u, null, null, 1, 0)->>'ok')::boolean is not true then raise exception 'demo cap applied to a real user'; end if;

  -- Hourly cap (per user and capability).
  r := public.ai_reserve('correction', '17000000-0000-0000-0000-000000000005', null, null, 1, 40, 2);
  r := public.ai_reserve('correction', '17000000-0000-0000-0000-000000000005', null, null, 1, 40, 2);
  r := public.ai_reserve('correction', '17000000-0000-0000-0000-000000000005', null, null, 1, 40, 2);
  if r->>'reason' <> 'rate_limited' or (r->>'limit')::int <> 2 then raise exception 'hourly cap: %', r; end if;

  -- Stale reservations stop counting.
  update public.ai_usage set created_at = now() - interval '1 hour' where id = (select max(id) from public.ai_usage where status = 'reserved');
  if public.ai_release_stale() < 1 then raise exception 'stale reservation released'; end if;

  -- Grants: service role only.
  if has_function_privilege('authenticated', 'public.ai_reserve(text, uuid, uuid, uuid, numeric, int, int)', 'execute')
     or has_function_privilege('anon', 'public.ai_reserve(text, uuid, uuid, uuid, numeric, int, int)', 'execute')
     or has_function_privilege('authenticated', 'public.ai_settle(bigint, text, text, text, int, boolean, text, int, jsonb, numeric, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.ai_settle(bigint, text, text, text, int, boolean, text, int, jsonb, numeric, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.ai_used(text, uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.effective_plan(uuid, uuid)', 'execute') then
    raise exception 'metering functions must be service-role only';
  end if;
  if not has_function_privilege('service_role', 'public.ai_reserve(text, uuid, uuid, uuid, numeric, int, int)', 'execute') then raise exception 'service role'; end if;
  -- The advisory lock is taken on the subject.
  if position('pg_advisory_xact_lock' in pg_get_functiondef('public.ai_reserve(text, uuid, uuid, uuid, numeric, int, int)'::regprocedure)) = 0 then
    raise exception 'ai_reserve must serialise per subject';
  end if;
end $$;

-- Readers count the same way and answer only for the caller.
set local role authenticated;
select pg_temp.as_user('17000000-0000-0000-0000-000000000001');
do $$ begin
  if (public.ai_allowance(null, 'analysis')->>'used')::int <> 5 or (public.ai_allowance(null, 'analysis')->>'limit')::int <> 5 then
    raise exception 'ai_allowance: %', public.ai_allowance(null, 'analysis'); end if;
  if (public.my_usage()->>'used')::int <> 5 or (public.my_usage()->>'monthly_checks')::int <> 5 or public.my_usage()->>'plan' <> 'free' then
    raise exception 'my_usage: %', public.my_usage(); end if;
  if (public.my_subscription()->'usage'->'analysis'->>'used')::int <> 5 then raise exception 'my_subscription usage'; end if;
  -- Oracle closed: another user's personal usage and a foreign org.
  perform pg_temp.expect_error($q$select public.ai_allowance(null, 'analysis', '17000000-0000-0000-0000-000000000002')$q$, 'code:forbidden');
  perform pg_temp.expect_error($q$select public.ai_allowance('27000000-0000-0000-0000-000000000001', 'script')$q$, 'code:forbidden');
  perform pg_temp.expect_error($q$select public.ai_reserve('ask', '17000000-0000-0000-0000-000000000001', null, null)$q$, 'permission denied');
  perform pg_temp.expect_error($q$insert into public.ai_usage (capability, provider) values ('ask', 'gemini')$q$, 'permission denied');
  perform pg_temp.expect_error($q$update public.ai_usage set status = 'released'$q$, 'permission denied');
end $$;
select pg_temp.as_user('17000000-0000-0000-0000-000000000002');
do $$ begin
  if (public.ai_allowance('27000000-0000-0000-0000-000000000001', 'script')->>'ok')::boolean then raise exception 'org script exhausted'; end if;
  if (public.ai_allowance('27000000-0000-0000-0000-000000000001', 'script')->>'limit')::int <> 2 then raise exception 'org limit'; end if;
end $$;
reset role;

select pass('ai metering: limit edge, reuse, counting rules, plan and override limits, demo and hourly caps, grants');
select * from finish();
rollback;
