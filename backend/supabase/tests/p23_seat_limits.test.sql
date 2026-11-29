-- Final polish (BE): seat limits on the server (20261130110000_v2_seat_limits). A seat = an active internal member;
-- open internal invitations reserve seats; external partners take none; the smaller scheduled plan applies to new
-- seats; plan changes onto a plan smaller than the team are refused; sandbox invitations do not reserve seats; the
-- service role is trusted; every seat check holds the per-organisation advisory lock until the transaction ends.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

insert into auth.users (id, email) values
  ('23000000-0000-0000-0000-000000000001', 'owner@seat.test'), ('23000000-0000-0000-0000-000000000002', 'm2@seat.test'),
  ('23000000-0000-0000-0000-000000000003', 'm3@seat.test'), ('23000000-0000-0000-0000-000000000004', 'm4@seat.test'),
  ('23000000-0000-0000-0000-000000000005', 'm5@seat.test'), ('23000000-0000-0000-0000-000000000006', 'm6@seat.test'),
  ('23000000-0000-0000-0000-000000000007', 'partner@seat.test'), ('23000000-0000-0000-0000-000000000008', 'm8@seat.test'),
  ('23000000-0000-0000-0000-000000000009', 'sandbox-owner@seat.test');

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
-- Does this transaction hold the seat lock of the organisation? (two-key advisory lock: classid/objid, objsubid 2)
create or replace function pg_temp.holds_seat_lock(_org uuid) returns boolean language sql as $$
  select exists (select 1 from pg_locks l where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.objsubid = 2 and l.granted
                 and l.classid::bigint = (hashtext('org_seats')::bigint & 4294967295)
                 and l.objid::bigint = (hashtext(_org::text)::bigint & 4294967295))
$$;
grant execute on function pg_temp.holds_seat_lock(uuid) to authenticated;

-- A new organisation starts on the Team trial: 5 seats.
set local role authenticated;
select pg_temp.as_user('23000000-0000-0000-0000-000000000001');
select set_config('test.org', public.create_organization('Seats Co')::text, true);

do $$ declare o uuid := current_setting('test.org')::uuid; _t text; begin
  if public.org_seat_limit(o) <> 5 then raise exception 'team trial seats: %', public.org_seat_limit(o); end if;
  if pg_temp.holds_seat_lock(o) is distinct from true then raise exception 'create_organization took no seat lock'; end if;
  -- owner + 4 invitations = 5 seats.
  perform public.create_org_invite(o, 'm2@seat.test', 'admin');
  perform public.create_org_invite(o, 'm3@seat.test', 'reviewer');
  perform public.create_org_invite(o, 'm4@seat.test', 'creator');
  perform public.create_org_invite(o, 'M5@Seat.test', 'viewer');
  -- The sixth seat is refused, with the numbers in DETAIL.
  perform pg_temp.expect_error(format('select public.create_org_invite(%L, %L, %L)', o, 'm6@seat.test', 'creator'), 'code:seat_limit');
  begin
    perform public.create_org_invite(o, 'm6@seat.test', 'creator');
  exception when others then
    get stacked diagnostics _t = pg_exception_detail;
    if (_t::jsonb->>'used')::int <> 1 or (_t::jsonb->>'reserved')::int <> 4 or (_t::jsonb->>'limit')::int <> 5 then raise exception 'detail: %', _t; end if;
  end;
  -- A second invitation to an address that already has one takes no second seat; partners take no seat.
  perform public.create_org_invite(o, 'm5@seat.test', 'creator');
  perform public.create_org_invite(o, 'partner@seat.test', 'external_reviewer');
  -- Revoking frees the reservation.
  perform public.revoke_org_invite((select id from public.org_invites where org_id = o and email = 'm4@seat.test'));
  perform public.create_org_invite(o, 'm6@seat.test', 'creator');
  if (public.my_subscription(o)->'entitlements'->>'seats_reserved')::int <> 4
     or (public.my_subscription(o)->'entitlements'->>'seat_limit')::int <> 5 then
    raise exception 'my_subscription seats: %', public.my_subscription(o)->'entitlements'; end if;
end $$;

-- Accepting an invitation fills the reserved seat (the invitation itself is not counted twice).
reset role;
create temp table tok as select email, role, token from public.org_invites where org_id = current_setting('test.org')::uuid;
grant select on tok to authenticated;
set local role authenticated;
select pg_temp.as_user('23000000-0000-0000-0000-000000000002');
select public.accept_org_invite((select token from tok where email = 'm2@seat.test'));
select pg_temp.as_user('23000000-0000-0000-0000-000000000003');
select public.accept_org_invite((select token from tok where email = 'm3@seat.test'));

-- Over the limit (a seat added outside the invitation flow by the service role, e.g. legacy data): nobody is removed,
-- the open invitations can no longer be accepted, internal role changes still work.
reset role;
insert into public.org_members (org_id, user_id, role) values (current_setting('test.org')::uuid, '23000000-0000-0000-0000-000000000008', 'creator');
insert into public.org_members (org_id, user_id, role, access_status) values (current_setting('test.org')::uuid, '23000000-0000-0000-0000-000000000004', 'creator', 'active');
set local role authenticated;
select pg_temp.as_user('23000000-0000-0000-0000-000000000005');
do $$ begin
  perform pg_temp.expect_error(format('select public.accept_org_invite(%L)',
    (select token from tok where email = 'm5@seat.test' and role = 'creator')), 'code:seat_limit');
end $$;
select pg_temp.as_user('23000000-0000-0000-0000-000000000001');
do $$ declare o uuid := current_setting('test.org')::uuid; begin
  perform public.set_org_member_role(o, '23000000-0000-0000-0000-000000000008', 'reviewer');  -- internal → internal: no new seat
end $$;
reset role;
insert into public.org_members (org_id, user_id, role, access_status) values (current_setting('test.org')::uuid, '23000000-0000-0000-0000-000000000007', 'external_uploader', 'pending');
do $$ begin if public.org_seats_used(current_setting('test.org')::uuid) <> 5 then raise exception 'partners take no seat'; end if; end $$;
set local role authenticated;
select pg_temp.as_user('23000000-0000-0000-0000-000000000001');
do $$ declare o uuid := current_setting('test.org')::uuid; begin
  perform public.decide_partner_access(o, '23000000-0000-0000-0000-000000000007', true);  -- approving a partner: no seat
  perform pg_temp.expect_error(format('select public.set_org_member_role(%L, %L, %L)', o, '23000000-0000-0000-0000-000000000007', 'creator'), 'code:seat_limit');
end $$;

-- Plan changes: business (20) fits; moving back to team (5) with 5 members fits; with 6 it is refused.
do $$ declare o uuid := current_setting('test.org')::uuid; r jsonb; begin
  r := public.simulate_checkout('business', 'month', o);
  if public.org_seat_limit(o) <> 20 then raise exception 'business seats'; end if;
  perform public.set_org_member_role(o, '23000000-0000-0000-0000-000000000007', 'creator');  -- now 6 seats
  perform pg_temp.expect_error(format('select public.simulate_checkout(%L, %L, %L)', 'team', 'month', o), 'code:seats_over_limit');
  perform public.remove_org_member(o, '23000000-0000-0000-0000-000000000007');
  r := public.simulate_checkout('team', 'month', o);
  if r->'invoice'->>'kind' <> 'downgrade' then raise exception 'downgrade scheduled: %', r; end if;
  -- While the downgrade is scheduled, the smaller plan decides new seats (5 used → full).
  if public.org_seat_limit(o) <> 5 then raise exception 'scheduled limit: %', public.org_seat_limit(o); end if;
  perform pg_temp.expect_error(format('select public.create_org_invite(%L, %L, %L)', o, 'new@seat.test', 'viewer'), 'code:seat_limit');
  -- Keeping the current plan lifts it again.
  perform public.simulate_resume(o);
  if public.org_seat_limit(o) <> 20 then raise exception 'resume restores the limit'; end if;
  perform public.create_org_invite(o, 'new@seat.test', 'viewer');
end $$;

-- The service role (seed, maintenance) is trusted: no limit, no lock.
reset role;
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true);
set local role service_role;
do $$ declare o uuid := current_setting('test.org')::uuid; begin
  update public.subscriptions set plan_id = 'team', scheduled_plan_id = null where org_id = o and status = 'active';
  insert into public.org_members (org_id, user_id, role) values (o, '23000000-0000-0000-0000-000000000006', 'viewer');
  if public.org_seats_used(o) <> 6 then raise exception 'service insert'; end if;
end $$;
reset role;

-- Demo sandbox: visitors' invitations do not reserve seats (the next visitor can still invite); members do count.
insert into public.organizations (id, name, created_by) values ('33000000-0000-0000-0000-000000000001', 'Seat Sandbox', '23000000-0000-0000-0000-000000000009');
insert into public.org_members (org_id, user_id, role) values ('33000000-0000-0000-0000-000000000001', '23000000-0000-0000-0000-000000000009', 'owner');
insert into public.demo_sandbox_orgs (org_id) values ('33000000-0000-0000-0000-000000000001');
select public.demo_reset_subscriptions();
set local role authenticated;
select pg_temp.as_user('23000000-0000-0000-0000-000000000009');
do $$ declare s uuid := '33000000-0000-0000-0000-000000000001'; i int; begin
  if public.org_seat_limit(s) <> 20 then raise exception 'sandbox on business'; end if;
  for i in 1..25 loop perform public.create_org_invite(s, format('visitor%s@seat.test', i), 'viewer'); end loop;
  if (public.my_subscription(s)->'entitlements'->>'seats_reserved')::int <> 0 then raise exception 'sandbox reserves'; end if;
end $$;

-- Grants: the internals are not callable by clients.
reset role;
do $$ begin
  if has_function_privilege('authenticated', 'public.org_seats_used(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.org_seat_lock(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.org_seats_reserved(uuid)', 'execute')
     or has_function_privilege('anon', 'public.org_seat_limit(uuid)', 'execute') then raise exception 'seat internals exposed'; end if;
end $$;

select pass('seat limits: invitations reserve, acceptance and role changes need a seat, partners free, scheduled downgrade, plan changes, sandbox, service role, lock held');
select * from finish();
rollback;
