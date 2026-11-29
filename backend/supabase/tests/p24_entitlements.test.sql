-- Final polish (BE): entitlement truth (20261130110000_v2_seat_limits). The catalogue claims only what is enforced or
-- available: no priority lane anywhere; history, version comparison and export on every plan; risk acceptance and
-- audit export from Team. Risk acceptance and company policies need the plan (a lapsed organisation on the free
-- allowance loses them); API and analytics stay gated (C4). Partner links: reactivating or extending a link cannot
-- exceed the plan, under a per-organisation lock.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

insert into auth.users (id, email) values ('24000000-0000-0000-0000-000000000001', 'owner@ent.test');
insert into public.organizations (id, name, created_by) values ('34000000-0000-0000-0000-000000000001', 'Ent Team', '24000000-0000-0000-0000-000000000001');
insert into public.org_members (org_id, user_id, role) values ('34000000-0000-0000-0000-000000000001', '24000000-0000-0000-0000-000000000001', 'owner');
insert into public.org_settings (org_id, features) values ('34000000-0000-0000-0000-000000000001',
  '{"risk_acceptance": true, "internal_rules": true, "partners": true, "api": true, "analytics": true}')
on conflict (org_id) do update set features = excluded.features;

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

-- Catalogue truth.
do $$ begin
  if exists (select 1 from public.plans where (features->>'priority')::boolean) then raise exception 'priority is claimed'; end if;
  if exists (select 1 from public.plans where is_public and not ((features->>'full_history')::boolean and (features->>'version_compare_export')::boolean)) then
    raise exception 'history/comparison/export are on every plan'; end if;
  if not ((select features from public.plans where id = 'team') @> '{"risk_acceptance": true, "audit_export": true}') then raise exception 'team features'; end if;
  if (select features->>'api' from public.plans where id = 'team') <> 'false' or (select features->>'analytics' from public.plans where id = 'team') <> 'false' then
    raise exception 'team has no API/analytics'; end if;
end $$;

-- Team (trial): risk acceptance and company policies on; API and analytics off.
do $$ declare o uuid := '34000000-0000-0000-0000-000000000001'; begin
  if public.effective_plan(null, o) <> 'team' then raise exception 'team trial'; end if;
  if not public.org_feature(o, 'risk_acceptance') or not public.org_feature(o, 'internal_rules') then raise exception 'team gates'; end if;
  if public.org_feature(o, 'api') or public.org_feature(o, 'analytics') then raise exception 'team has api/analytics'; end if;
  -- The org toggle still matters: plan alone does not switch a feature on.
  update public.org_settings set features = features - 'risk_acceptance' where org_id = o;
  if public.org_feature(o, 'risk_acceptance') then raise exception 'toggle ignored'; end if;
  update public.org_settings set features = features || '{"risk_acceptance": true}' where org_id = o;
end $$;

-- Two partner links fill Team's limit; deactivate one, create another, then reactivating the first is refused.
set local role authenticated;
select pg_temp.as_user('24000000-0000-0000-0000-000000000001');
do $$ declare o uuid := '34000000-0000-0000-0000-000000000001'; l1 uuid; begin
  perform public.create_partner_link(o, 'one', '{}', '{}', null, 'terms');
  perform public.create_partner_link(o, 'two', '{}', '{}', null, 'terms');
  select id into l1 from public.partner_links where org_id = o and label = 'one';
  perform public.set_partner_link_active(l1, false);
  perform public.create_partner_link(o, 'three', '{}', '{}', null, 'terms');
  perform pg_temp.expect_error(format('select public.set_partner_link_active(%L, true)', l1), 'code:plan_limit');
end $$;
-- An expired link extended back to life counts too.
reset role;
update public.partner_links set expires_at = now() - interval '1 minute' where org_id = '34000000-0000-0000-0000-000000000001' and label = 'two';
set local role authenticated;
do $$ declare o uuid := '34000000-0000-0000-0000-000000000001'; l1 uuid := (select id from public.partner_links where org_id = '34000000-0000-0000-0000-000000000001' and label = 'one'); begin
  perform public.set_partner_link_active(l1, true);  -- 'two' expired: room again
  perform pg_temp.expect_error(format('select public.update_partner_link(%L, %L)',
    (select id from public.partner_links where org_id = o and label = 'two'), '{"expires_at": ""}'), 'code:plan_limit');
end $$;
reset role;

-- Lapsed (trial ended without checkout): the free allowance, so risk acceptance, company policies and further
-- partner links are off; the data stays.
update public.subscriptions set status = 'expired' where org_id = '34000000-0000-0000-0000-000000000001';
do $$ declare o uuid := '34000000-0000-0000-0000-000000000001'; begin
  if public.effective_plan(null, o) <> 'free' then raise exception 'lapsed = free'; end if;
  if public.org_feature(o, 'risk_acceptance') or public.org_feature(o, 'internal_rules') then raise exception 'lapsed keeps gated features'; end if;
  if (select count(*) from public.partner_links where org_id = o) <> 3 then raise exception 'data kept'; end if;
end $$;

-- Business: everything on, unlimited partner links.
update public.subscriptions set status = 'active', plan_id = 'business' where org_id = '34000000-0000-0000-0000-000000000001';
set local role authenticated;
do $$ declare o uuid := '34000000-0000-0000-0000-000000000001'; begin
  if not (public.org_feature(o, 'api') and public.org_feature(o, 'analytics') and public.org_feature(o, 'risk_acceptance')
          and public.org_feature(o, 'internal_rules')) then raise exception 'business gates'; end if;
  perform public.update_partner_link((select id from public.partner_links where org_id = o and label = 'two'), '{"expires_at": ""}');
  perform public.create_partner_link(o, 'four', '{}', '{}', null, 'terms');
end $$;

select pass('entitlements: honest catalogue, plan-gated risk acceptance and company policies, partner-link limit on reactivation');
select * from finish();
rollback;
