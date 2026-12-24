-- PERF (20261224100000): the set-based read policy on promotions shows every user exactly the rows can_read_promotion()
-- allows: owner, internal reader roles, creator (own only), legal (escalated or decided cases only), external roles,
-- a member of another organisation, and nobody else. It stays limited to signed-in users.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email)
select ('27000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'u' || n || '@read.test' from generate_series(1, 11) n;
insert into public.organizations (id, name, created_by) values
  ('27000000-0000-0000-0000-0000000000a1', 'Read Test A', '27000000-0000-0000-0000-000000000001'),
  ('27000000-0000-0000-0000-0000000000b1', 'Read Test B', '27000000-0000-0000-0000-000000000010');
set local session_replication_role = replica;
delete from public.org_members where org_id in ('27000000-0000-0000-0000-0000000000a1', '27000000-0000-0000-0000-0000000000b1');
insert into public.org_members (org_id, user_id, role)
select '27000000-0000-0000-0000-0000000000a1', ('27000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, r::public.org_role
from unnest(array['owner', 'admin', 'compliance_lead', 'reviewer', 'viewer', 'creator', 'legal', 'external_uploader', 'external_reviewer'])
  with ordinality x(r, n);
insert into public.org_members (org_id, user_id, role) values
  ('27000000-0000-0000-0000-0000000000b1', '27000000-0000-0000-0000-000000000010', 'owner'),
  ('27000000-0000-0000-0000-0000000000b1', '27000000-0000-0000-0000-000000000007', 'viewer');
insert into public.promotions (id, owner_id, org_id, title, escalated_to, is_demo) values
  ('27000000-0000-0000-0000-00000000c001', '27000000-0000-0000-0000-000000000006', '27000000-0000-0000-0000-0000000000a1', 'creator ad', null, false),
  ('27000000-0000-0000-0000-00000000c002', '27000000-0000-0000-0000-000000000001', '27000000-0000-0000-0000-0000000000a1', 'escalated', '27000000-0000-0000-0000-000000000007', false),
  ('27000000-0000-0000-0000-00000000c003', '27000000-0000-0000-0000-000000000008', '27000000-0000-0000-0000-0000000000a1', 'partner ad', null, false),
  ('27000000-0000-0000-0000-00000000c004', '27000000-0000-0000-0000-000000000010', '27000000-0000-0000-0000-0000000000b1', 'other org', null, false),
  ('27000000-0000-0000-0000-00000000c005', '27000000-0000-0000-0000-000000000011', null, 'personal', null, false),
  ('27000000-0000-0000-0000-00000000c006', '27000000-0000-0000-0000-000000000011', null, 'sample', null, true);
set local session_replication_role = origin;

create temp table seen (uid uuid, pid uuid);
create temp table allowed (uid uuid, pid uuid);
grant all on seen, allowed to authenticated;
create function pg_temp.collect() returns void language plpgsql as $$
declare u uuid;
begin
  for u in select id from auth.users where email like '%@read.test' loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    insert into allowed select u, id from public.promotions where public.can_read_promotion(id);
    set local role authenticated;
    insert into seen select u, id from public.promotions;
    reset role;
  end loop;
end $$;
select pg_temp.collect();
create function pg_temp.n(_u int) returns bigint language sql as $$
  select count(*) from seen where uid = ('27000000-0000-0000-0000-0000000000' || lpad(_u::text, 2, '0'))::uuid
    and pid::text like '27000000-0000-0000-0000-00000000c%' $$;

select is((select count(*) from (select * from seen except select * from allowed) x), 0::bigint, 'nobody sees a row can_read_promotion refuses');
select is((select count(*) from (select * from allowed except select * from seen) x), 0::bigint, 'nobody loses a row can_read_promotion allows');
select is(array[pg_temp.n(1), pg_temp.n(4), pg_temp.n(5)], array[4, 4, 4]::bigint[], 'owner, reviewer and viewer read the organisation (3) and the sample');
select is(array[pg_temp.n(6), pg_temp.n(8), pg_temp.n(9)], array[2, 2, 1]::bigint[], 'creator and partner read their own ad only, the external reviewer none');
select is(array[pg_temp.n(7), pg_temp.n(10), pg_temp.n(11)], array[3, 2, 2]::bigint[], 'legal: the escalated case and the other organisation; the others: their own');
select is((select polroles::regrole[]::text from pg_policy where polname = 'promotions_select' and polrelid = 'public.promotions'::regclass), '{authenticated}', 'the policy is for signed-in users only');
select ok(not has_function_privilege('anon', 'public.my_org_ids(public.org_role[])', 'execute'), 'anon cannot call my_org_ids');
select * from finish();
rollback;
