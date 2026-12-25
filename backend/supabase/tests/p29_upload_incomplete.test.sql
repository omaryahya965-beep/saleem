-- 20261225120000: a check that waited for its original file keeps that reason when the watchdog closes it; a check that
-- was only started again after it (no longer waiting) or that stopped for another reason is still «stuck».
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email) values ('29000000-0000-0000-0000-000000000001', 'maker@p29.test');
insert into public.submissions (id, user_id, kind, caption, platform, product_category, status, error_message, attempts, heartbeat_at)
select ('29000000-0000-0000-0000-0000000000' || n)::uuid, '29000000-0000-0000-0000-000000000001', 'video', 'x', 'x', 'other',
       s::public.submission_status, e, 1, now() - make_interval(mins => m)
from (values
  ('a1', 'queued', 'code:upload_incomplete', 11),
  ('a2', 'queued', 'code:upload_incomplete', 9),
  ('a3', 'analyzing', 'code:upload_incomplete', 11),
  ('a4', 'queued', null, 11)
) x(n, s, e, m);
select is(public.fail_stuck_submissions(), 3, 'three checks are closed after ten minutes');
select is((select error_message from public.submissions where id = '29000000-0000-0000-0000-0000000000a1'), 'code:upload_incomplete', 'the missing file stays the reason');
select is((select status::text from public.submissions where id = '29000000-0000-0000-0000-0000000000a2'), 'queued', 'nine minutes: it still waits');
select is((select string_agg(error_message, ',' order by id) from public.submissions where id in ('29000000-0000-0000-0000-0000000000a3', '29000000-0000-0000-0000-0000000000a4')),
  'code:stuck_timeout,code:stuck_timeout', 'every other stopped check is still «stuck»');
select * from finish();
rollback;
