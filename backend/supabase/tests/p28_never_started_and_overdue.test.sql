-- 20261225100000: a check nobody started is never failed by the watchdog (15, 30, 60 minutes, a day), a check that
-- really stopped still is; «overdue» on the home is the review queue's rule (deadline or review period).
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('28000000-0000-0000-0000-000000000001', 'owner@p28.test'), ('28000000-0000-0000-0000-000000000002', 'maker@p28.test');
insert into public.organizations (id, name, created_by) values ('28000000-0000-0000-0000-0000000000a1', 'P28', '28000000-0000-0000-0000-000000000001');
insert into public.org_members (org_id, user_id, role) values
  ('28000000-0000-0000-0000-0000000000a1', '28000000-0000-0000-0000-000000000001', 'owner') on conflict do nothing;
insert into public.org_settings (org_id) values ('28000000-0000-0000-0000-0000000000a1') on conflict do nothing;

-- ---- Watchdog. now() is fixed inside a transaction, so time passes by moving the rows back.
insert into public.submissions (id, user_id, kind, caption, platform, product_category, status, attempts, heartbeat_at, created_at)
select ('28000000-0000-0000-0000-0000000000' || n)::uuid, '28000000-0000-0000-0000-000000000002', 'text', 'x', 'x', 'other',
       s::public.submission_status, a, h, c
from (values
  ('b1', 'queued', 0, null::timestamptz, now()),                                                   -- never started
  ('b2', 'queued', 1, now(), now()),                                                               -- claimed, then put back
  ('b3', 'analyzing', 1, now(), now()),                                                            -- a worker that dies
  ('b4', 'transcribing', 1, now() + interval '1 day', now())                                       -- a worker that lives
) x(n, s, a, h, c);
create function pg_temp.pass_minutes(_m int) returns void language plpgsql as $$
begin
  update public.submissions set created_at = created_at - make_interval(mins => _m), heartbeat_at = heartbeat_at - make_interval(mins => _m)
  where user_id = '28000000-0000-0000-0000-000000000002';
  perform public.fail_stuck_submissions();
end $$;
create function pg_temp.states() returns text language sql as $$
  select string_agg(status::text, ',' order by id) from public.submissions where user_id = '28000000-0000-0000-0000-000000000002'
$$;
select pg_temp.pass_minutes(5);
select is(pg_temp.states(), 'queued,queued,analyzing,transcribing', '5 minutes: nothing is failed yet');
select pg_temp.pass_minutes(10);
select is(pg_temp.states(), 'queued,failed,failed,transcribing', '15 minutes: the stopped checks fail, the one never started does not');
select pg_temp.pass_minutes(15);
select is(pg_temp.states(), 'queued,failed,failed,transcribing', '30 minutes: unchanged');
select pg_temp.pass_minutes(30);
select is(pg_temp.states(), 'queued,failed,failed,transcribing', '60 minutes: unchanged');
select pg_temp.pass_minutes(1500);
select is(pg_temp.states(), 'queued,failed,failed,failed', 'a day: still not failed; the live worker is once its heartbeat stops');
select is((select count(*)::int from public.submissions where user_id = '28000000-0000-0000-0000-000000000002' and error_message = 'code:stuck_timeout'), 3,
  'a failed check carries the code');
select is((select count(*)::int from public.notifications where submission_id = '28000000-0000-0000-0000-0000000000b1'), 0, 'no failure notification for it');

-- Its file is still deleted after 24 hours (the watchdog used to make that happen by failing it).
create function pg_temp.due(_id uuid) returns boolean language sql as $$ select _id in (select id from public.media_retention_candidates(1000)) $$;
select ok(not pg_temp.due('28000000-0000-0000-0000-0000000000b1'), 'a written ad has no file to delete');
update public.submissions set kind = 'image' where id = '28000000-0000-0000-0000-0000000000b1';
select ok(pg_temp.due('28000000-0000-0000-0000-0000000000b1'), 'a day: the file of a check nobody started is due for deletion');
update public.submissions set created_at = now() - interval '23 hours' where id = '28000000-0000-0000-0000-0000000000b1';
select ok(not pg_temp.due('28000000-0000-0000-0000-0000000000b1'), 'not before 24 hours');

-- ---- Overdue. Working days Sunday to Thursday, review period 3 days.
insert into public.promotions (id, owner_id, org_id, title, review_status, deadline_at, submitted_at) values
  ('28000000-0000-0000-0000-00000000c001', '28000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-0000000000a1', 'late deadline', 'in_review', now() - interval '1 hour', now()),
  ('28000000-0000-0000-0000-00000000c002', '28000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-0000000000a1', 'waited too long', 'pending_review', null, now() - interval '14 days'),
  ('28000000-0000-0000-0000-00000000c003', '28000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-0000000000a1', 'on time', 'pending_review', now() + interval '9 days', now()),
  ('28000000-0000-0000-0000-00000000c004', '28000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-0000000000a1', 'decided', 'approved', now() - interval '9 days', now() - interval '14 days'),
  ('28000000-0000-0000-0000-00000000c005', '28000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-0000000000a1', 'back with the maker', 'changes_requested', null, now() - interval '14 days');
select set_config('request.jwt.claim.sub', '28000000-0000-0000-0000-000000000001', true), set_config('request.jwt.claim.role', 'authenticated', true);
select is((public.workspace_overview('28000000-0000-0000-0000-0000000000a1')->>'overdue')::int, 2, 'the home counts the late deadline and the long wait');
update public.org_settings set review_sla_business_days = 30 where org_id = '28000000-0000-0000-0000-0000000000a1';
select is((public.workspace_overview('28000000-0000-0000-0000-0000000000a1')->>'overdue')::int, 1, 'the organisation''s own review period is used');
-- The same dates as the browser's test (frontend/src/test/overdue.test.ts).
select is(public.business_days_between('2026-11-15T09:00:00Z', '2026-11-18T09:00:00Z'), 3, 'Sunday to Wednesday: 3 working days');
select is(public.business_days_between('2026-11-15T09:00:00Z', '2026-11-22T09:00:00Z'), 5, 'a week: 5 working days');
select is(public.business_days_between('2026-11-15T20:59:00Z', '2026-11-15T21:00:00Z'), 1, 'the day changes at midnight in Riyadh');
select * from finish();
rollback;
