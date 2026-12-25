-- A check whose analysis is finished waits (`queued`, code:upload_incomplete) while its original file is still being
-- uploaded. When the file never comes, the watchdog closes it after ten minutes as before, but it now keeps the real
-- reason instead of «the check stopped responding». One function, no table and no row is changed by this migration; same
-- signature, grants, schedule and conditions as 20261225100000.
create or replace function public.fail_stuck_submissions()
returns int language plpgsql security definer set search_path = public as $$
declare _n int;
begin
  update public.submissions
  set status = 'failed',
      error_message = case when status = 'queued' and error_message = 'code:upload_incomplete' then error_message else 'code:stuck_timeout' end
  where status in ('queued', 'extracting', 'transcribing', 'analyzing')
    and not (status = 'queued' and heartbeat_at is null and attempts = 0)
    and coalesce(heartbeat_at, created_at) < now() - interval '10 minutes'
    and not is_demo;
  get diagnostics _n = row_count;
  return _n;
end $$;
revoke all on function public.fail_stuck_submissions() from public, anon, authenticated;
