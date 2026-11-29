-- Transformation C4: plans, subscriptions and simulated billing. Catalogue, trial on organisation creation,
-- permissions (only owner/admin manage org billing; any member reads plan and usage), upgrade now / downgrade at
-- period end, enterprise and non-public plans refused, VAT 15%, immutable invoice numbers, no card data, RLS
-- isolation between organisations and users, plan gating (API keys, webhooks, analytics, partner links), the daily
-- lifecycle (renewal, trial end, scheduled downgrade) and the demo reset.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

insert into auth.users (id, email) values
  ('18000000-0000-0000-0000-000000000001', 'owner-a@bill.test'), ('18000000-0000-0000-0000-000000000002', 'admin-a@bill.test'),
  ('18000000-0000-0000-0000-000000000003', 'viewer-a@bill.test'), ('18000000-0000-0000-0000-000000000004', 'owner-b@bill.test'),
  ('18000000-0000-0000-0000-000000000005', 'solo@bill.test'), ('18000000-0000-0000-0000-000000000006', 'solo2@bill.test'),
  ('18000000-0000-0000-0000-000000000007', 'demo@bill.test');
update public.profiles set plan_id = 'free' where id::text like '18000000-%';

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

-- Catalogue (anon) matches the business model.
set local role anon;
do $$ begin
  if (select string_agg(id, ',' order by sort) from public.plan_catalog()) <> 'free,creator,creator_pro,team,business,enterprise' then
    raise exception 'catalogue: %', (select string_agg(id, ',' order by sort) from public.plan_catalog()); end if;
  if (select price_monthly_sar from public.plan_catalog() where id = 'business') <> 3490
     or (select price_yearly_sar from public.plan_catalog() where id = 'creator') <> 890
     or (select (limits->>'analysis')::int from public.plan_catalog() where id = 'team') <> 300
     or (select seats from public.plan_catalog() where id = 'business') <> 20
     or not (select contact_sales from public.plan_catalog() where id = 'enterprise') then
    raise exception 'catalogue values';
  end if;
  if exists (select 1 from public.plan_catalog() where id = 'agency') then raise exception 'legacy agency is not public'; end if;
  perform pg_temp.expect_error($q$select public.simulate_checkout('creator', 'month')$q$, 'permission denied');
  perform pg_temp.expect_error($q$select * from public.subscriptions$q$, 'permission denied');
end $$;
reset role;
do $$ begin
  -- No card data anywhere in the billing model.
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name in ('subscriptions', 'billing_events', 'plans')
             and column_name ~ '(card|pan|cvv|cvc|expiry|iban)') then raise exception 'card-like column found'; end if;
end $$;

-- A free individual creates an organisation: allowed, a 14-day simulated team trial starts.
set local role authenticated;
select pg_temp.as_user('18000000-0000-0000-0000-000000000001');
select set_config('test.org_a', public.create_organization('Billing A')::text, true);
reset role;
insert into public.org_members (org_id, user_id, role) values
  (current_setting('test.org_a')::uuid, '18000000-0000-0000-0000-000000000002', 'admin'),
  (current_setting('test.org_a')::uuid, '18000000-0000-0000-0000-000000000003', 'viewer');
insert into public.organizations (id, name, created_by) values ('28000000-0000-0000-0000-000000000002', 'Billing B', '18000000-0000-0000-0000-000000000004');
insert into public.org_members (org_id, user_id, role) values ('28000000-0000-0000-0000-000000000002', '18000000-0000-0000-0000-000000000004', 'owner');
-- A legacy organisation with no subscription at all is treated as team active.
insert into public.organizations (id, name, created_by) values ('28000000-0000-0000-0000-000000000003', 'Legacy', '18000000-0000-0000-0000-000000000004');
delete from public.subscriptions where org_id = '28000000-0000-0000-0000-000000000003';
do $$ declare a uuid := current_setting('test.org_a')::uuid; begin
  if (select status || ':' || plan_id from public.subscriptions where org_id = a) <> 'trialing:team' then raise exception 'trial not started'; end if;
  if (select trial_ends_at::date - now()::date from public.subscriptions where org_id = a) <> 14 then raise exception 'trial length'; end if;
  if public.effective_plan(null, '28000000-0000-0000-0000-000000000003') <> 'team' then raise exception 'legacy org = team'; end if;
end $$;

set local role authenticated;
-- The viewer reads the plan and usage but cannot manage billing.
select pg_temp.as_user('18000000-0000-0000-0000-000000000003');
do $$ declare a uuid := current_setting('test.org_a')::uuid; r jsonb := public.my_subscription(current_setting('test.org_a')::uuid); begin
  if r->'plan'->>'id' <> 'team' or (r->>'can_manage')::boolean or r->'usage'->'analysis'->>'limit' <> '300' then raise exception 'viewer view: %', r; end if;
  if r->'subscription' ? 'interval' then raise exception 'viewer sees billing details'; end if;
  perform pg_temp.expect_error(format('select public.simulate_checkout(%L, %L, %L)', 'business', 'month', a), 'code:forbidden');
  perform pg_temp.expect_error(format('select public.simulate_cancel(%L)', a), 'code:forbidden');
  perform pg_temp.expect_error(format('select * from public.billing_history(%L)', a), 'code:forbidden');
  if exists (select 1 from public.subscriptions) then raise exception 'viewer reads subscription rows'; end if;
end $$;
-- The owner of another organisation sees nothing of A.
select pg_temp.as_user('18000000-0000-0000-0000-000000000004');
do $$ declare a uuid := current_setting('test.org_a')::uuid; begin
  perform pg_temp.expect_error(format('select public.my_subscription(%L)', a), 'code:forbidden');
  perform pg_temp.expect_error(format('select public.simulate_checkout(%L, %L, %L)', 'team', 'month', a), 'code:forbidden');
  if exists (select 1 from public.subscriptions where org_id = a) then raise exception 'cross-org subscription read'; end if;
  if public.plan_allows(a, 'review_workflow') then raise exception 'plan_allows answers for a foreign org'; end if;
end $$;

-- The admin converts the trial to Business (an upgrade with VAT) and manages it.
select pg_temp.as_user('18000000-0000-0000-0000-000000000002');
do $$ declare a uuid := current_setting('test.org_a')::uuid; r jsonb; inv text; begin
  perform pg_temp.expect_error(format('select public.simulate_checkout(%L, %L, %L)', 'enterprise', 'month', a), 'code:contact_sales');
  perform pg_temp.expect_error(format('select public.simulate_checkout(%L, %L, %L)', 'agency', 'month', a), 'code:plan_not_available');
  perform pg_temp.expect_error(format('select public.simulate_checkout(%L, %L, %L)', 'creator', 'month', a), 'code:plan_audience');
  perform pg_temp.expect_error(format('select public.simulate_checkout(%L, %L, %L)', 'team', 'week', a), 'code:invalid_interval');
  -- Gating before the upgrade: team has no API.
  perform pg_temp.expect_error(format('select public.create_api_key(%L, %L, %L, 30)', a, 'k', '{promotions:read}'), 'code:plan_feature_missing');
  perform pg_temp.expect_error(format('select public.save_webhook_endpoint(%L, %L, %L, %L)', a, 'webhook', 'https://example.com/h', '{submitted}'), 'code:plan_feature_missing');
  r := public.simulate_checkout('team', 'month', a);
  if r->'invoice'->>'kind' <> 'checkout' or (r->'invoice'->>'amount_sar')::numeric <> 1190 or (r->'invoice'->>'vat_sar')::numeric <> 178.5
     or (r->'invoice'->>'total_sar')::numeric <> 1368.5 or r->'subscription'->>'status' <> 'active' then raise exception 'trial checkout: %', r; end if;
  perform pg_temp.expect_error(format('select public.simulate_checkout(%L, %L, %L)', 'team', 'month', a), 'code:already_on_plan');
  r := public.simulate_checkout('business', 'year', a);
  if r->'invoice'->>'kind' <> 'upgrade' or (r->'invoice'->>'amount_sar')::numeric <> 34900 or (r->'invoice'->>'vat_sar')::numeric <> 5235
     or (r->'invoice'->>'total_sar')::numeric <> 40135 or r->'subscription'->>'plan_id' <> 'business' then raise exception 'upgrade: %', r; end if;
  inv := r->'invoice'->>'invoice_no';
  if inv !~ '^SLM-SIM-[0-9]{4}-[0-9]{6}$' then raise exception 'invoice number %', inv; end if;
  if public.my_subscription(a)->'plan'->>'id' <> 'business' then raise exception 'upgrade applies immediately'; end if;
  -- Downgrade: scheduled at period end, nothing charged now.
  r := public.simulate_checkout('team', 'month', a);
  if r->'invoice'->>'kind' <> 'downgrade' or (r->'invoice'->>'total_sar')::numeric <> 0 or r->'invoice'->'meta'->>'scheduled_plan' <> 'team'
     or r->'invoice'->>'invoice_no' is not null then raise exception 'downgrade: %', r; end if;
  if public.my_subscription(a)->'plan'->>'id' <> 'business' or public.my_subscription(a)->'subscription'->>'scheduled_plan' <> 'team' then
    raise exception 'downgrade must wait for the period end'; end if;
  -- Resume cancels the scheduled downgrade; cancel then resume.
  perform public.simulate_resume(a);
  if public.my_subscription(a)->'subscription'->>'scheduled_plan' is not null then raise exception 'resume clears the downgrade'; end if;
  perform public.simulate_cancel(a);
  perform pg_temp.expect_error(format('select public.simulate_cancel(%L)', a), 'code:already_canceled');
  perform public.simulate_resume(a);
  perform pg_temp.expect_error(format('select public.simulate_resume(%L)', a), 'code:nothing_to_resume');
  if (select count(*) from public.billing_history(a)) <> 6 then raise exception 'history: %', (select count(*) from public.billing_history(a)); end if;
  -- Business unlocks the API (the org toggle is still needed) and analytics.
  update public.org_settings set features = coalesce(features, '{}') || '{"api": true, "analytics": true, "partners": true}' where org_id = a;
  if public.create_api_key(a, 'k', '{promotions:read}', 30) not like 'slm_%' then raise exception 'api key on business'; end if;
  if not public.plan_allows(a, 'analytics') or not public.plan_allows(a, 'partner_links') then raise exception 'business features'; end if;
  -- Invoices are immutable and not client-writable.
  perform pg_temp.expect_error($q$update public.billing_events set amount_sar = 0$q$, 'permission denied');
  perform pg_temp.expect_error($q$insert into public.subscriptions (org_id, plan_id, status, current_period_end) values (gen_random_uuid(), 'business', 'active', now())$q$, 'permission denied');
end $$;
reset role;
do $$ declare a uuid := current_setting('test.org_a')::uuid; begin
  perform pg_temp.expect_error($q$update public.billing_events set meta = '{}'$q$, 'code:immutable');
  if (select count(distinct invoice_no) from public.billing_events e join public.subscriptions s on s.id = e.subscription_id where s.org_id = a and invoice_no is not null) <> 2 then
    raise exception 'two paid invoices'; end if;
end $$;

-- Team gating: two partner links, then the plan limit.
update public.org_settings set features = '{"partners": true}' where org_id = '28000000-0000-0000-0000-000000000002';
set local role authenticated;
select pg_temp.as_user('18000000-0000-0000-0000-000000000004');
do $$ declare b uuid := '28000000-0000-0000-0000-000000000002'; begin
  if public.my_subscription(b)->'subscription'->>'status' <> 'trialing' then raise exception 'B trialing'; end if;
  perform public.create_partner_link(b, 'one', '{}', '{}', null, 'terms');
  perform public.create_partner_link(b, 'two', '{}', '{}', null, 'terms');
  perform pg_temp.expect_error(format('select public.create_partner_link(%L, %L, %L, %L, null, %L)', b, 'three', '{}', '{}', 'terms'), 'code:plan_limit');
end $$;

-- Personal: self only, individual plans only; users never see each other's billing.
select pg_temp.as_user('18000000-0000-0000-0000-000000000005');
do $$ declare r jsonb; begin
  if public.my_subscription()->'plan'->>'id' <> 'free' or not (public.my_subscription()->>'can_manage')::boolean then raise exception 'free personal'; end if;
  perform pg_temp.expect_error($q$select public.simulate_checkout('team', 'month')$q$, 'code:plan_audience');
  perform pg_temp.expect_error($q$select public.simulate_checkout('free', 'month')$q$, 'code:already_on_plan');
  r := public.simulate_checkout('creator', 'month');
  if (r->'invoice'->>'total_sar')::numeric <> 102.35 or (select plan_id from public.profiles where id = auth.uid()) <> 'creator' then raise exception 'creator: %', r; end if;
  if (public.my_subscription()->'usage'->'analysis'->>'limit')::int <> 60 then raise exception 'creator limits'; end if;
  r := public.simulate_checkout('free', 'month');
  if r->'invoice'->>'kind' <> 'downgrade' then raise exception 'to free is a scheduled downgrade'; end if;
end $$;
select pg_temp.as_user('18000000-0000-0000-0000-000000000006');
do $$ begin
  if exists (select 1 from public.subscriptions) or exists (select 1 from public.billing_events) then raise exception 'user reads another user''s billing'; end if;
  if (select count(*) from public.billing_history()) <> 0 then raise exception 'history isolation'; end if;
end $$;
reset role;

-- Daily lifecycle: period ends apply the scheduled downgrade to free (canceled), renew A, expire an ended trial.
update public.subscriptions set current_period_end = now() - interval '1 minute'
 where user_id = '18000000-0000-0000-0000-000000000005' or org_id = current_setting('test.org_a')::uuid;
update public.subscriptions set trial_ends_at = now() - interval '1 minute' where org_id = '28000000-0000-0000-0000-000000000002';
do $$ declare r jsonb := public.billing_lifecycle(); a uuid := current_setting('test.org_a')::uuid; begin
  if (select status from public.subscriptions where user_id = '18000000-0000-0000-0000-000000000005') <> 'canceled'
     or (select plan_id from public.profiles where id = '18000000-0000-0000-0000-000000000005') <> 'free' then raise exception 'scheduled free'; end if;
  if (select status from public.subscriptions where org_id = a and status = 'active') is null
     or not exists (select 1 from public.billing_events e join public.subscriptions s on s.id = e.subscription_id where s.org_id = a and e.kind = 'renewal' and e.total_sar = 40135)
    then raise exception 'renewal: %', r; end if;
  if (select status from public.subscriptions where org_id = '28000000-0000-0000-0000-000000000002') <> 'expired' then raise exception 'trial end'; end if;
  if public.effective_plan(null, '28000000-0000-0000-0000-000000000002') <> 'free' then raise exception 'lapsed org = free allowance'; end if;
end $$;

-- Demo reset: the sandbox goes back to business and individual demos to creator, whatever a visitor did.
insert into public.organizations (id, name, created_by) values ('28000000-0000-0000-0000-000000000009', 'Bill Sandbox', '18000000-0000-0000-0000-000000000007');
insert into public.demo_sandbox_orgs (org_id) values ('28000000-0000-0000-0000-000000000009');
insert into public.personal_workspaces (user_id, is_demo, expires_at) values ('18000000-0000-0000-0000-000000000006', true, now() + interval '1 hour');
update public.subscriptions set cancel_at_period_end = true, plan_id = 'team' where org_id = '28000000-0000-0000-0000-000000000009';
do $$ begin
  perform public.demo_reset_subscriptions();
  if (select plan_id || ':' || status || ':' || cancel_at_period_end from public.subscriptions where org_id = '28000000-0000-0000-0000-000000000009') <> 'business:active:false' then
    raise exception 'sandbox reset'; end if;
  if public.effective_plan('18000000-0000-0000-0000-000000000006', null) <> 'creator' then raise exception 'individual demo on creator'; end if;
  if has_function_privilege('authenticated', 'public.billing_lifecycle()', 'execute') or has_function_privilege('authenticated', 'public.demo_reset_subscriptions()', 'execute')
     or has_function_privilege('authenticated', 'public.billing_record(uuid, text, numeric, jsonb)', 'execute') then raise exception 'service-only billing functions'; end if;
  if not has_function_privilege('anon', 'public.plan_catalog()', 'execute') then raise exception 'catalogue is public'; end if;
end $$;

select pass('subscriptions: catalogue, trial, permissions, upgrade/downgrade, VAT, invoices, isolation, gating, lifecycle, demo reset');
select * from finish();
rollback;
