-- D241: the organisation's enabled roles are enforced on the server (invites and role changes), set atomically by
-- members managers only; owner and roles that members already hold always stay enabled.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

insert into auth.users (id, email) values
  ('21000000-0000-0000-0000-000000000001', 'owner@er.test'), ('21000000-0000-0000-0000-000000000002', 'viewer@er.test'),
  ('21000000-0000-0000-0000-000000000003', 'creator@er.test');
insert into public.organizations (id, name, created_by) values ('31000000-0000-0000-0000-000000000001', 'ER Org', '21000000-0000-0000-0000-000000000001');
insert into public.org_members (org_id, user_id, role) values
  ('31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000001', 'owner'),
  ('31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000002', 'viewer'),
  ('31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000003', 'creator');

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

set local role authenticated;
do $$
declare r jsonb;
begin
  -- Without enabled_roles every role is enabled.
  if not public.org_role_enabled('31000000-0000-0000-0000-000000000001', 'reviewer') then raise exception 'default should enable every role'; end if;

  -- Only members managers set the list.
  perform pg_temp.as_user('21000000-0000-0000-0000-000000000003');
  perform pg_temp.expect_error($q$select public.set_enabled_roles('31000000-0000-0000-0000-000000000001', array['creator']::public.org_role[])$q$, 'code:forbidden');

  -- The owner keeps only creator: owner (always) and viewer (held by a member) stay enabled too.
  perform pg_temp.as_user('21000000-0000-0000-0000-000000000001');
  r := public.set_enabled_roles('31000000-0000-0000-0000-000000000001', array['creator']::public.org_role[]);
  if not (r ? 'owner' and r ? 'creator' and r ? 'viewer') or r ? 'reviewer' then raise exception 'unexpected list %', r; end if;

  -- A disabled role cannot be assigned; an enabled one can.
  perform pg_temp.expect_error($q$select public.set_org_member_role('31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000002', 'reviewer')$q$, 'code:role_disabled');
  perform public.set_org_member_role('31000000-0000-0000-0000-000000000001', '21000000-0000-0000-0000-000000000002', 'creator');
  if (select role from public.org_members where user_id = '21000000-0000-0000-0000-000000000002') <> 'creator' then raise exception 'enabled role not assigned'; end if;

  if has_function_privilege('anon', 'public.set_enabled_roles(uuid, public.org_role[])', 'execute') then raise exception 'anon can set roles'; end if;
end $$;

select pass('enabled roles: server-side enforcement, managers only, owner and held roles kept');
select * from finish();
rollback;
