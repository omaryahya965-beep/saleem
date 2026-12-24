-- Rollback of 20261225100000_never_started_and_overdue.sql: the functions as they were before (no data involved).
-- Note: the old watchdog comes back with it. At its next run it fails every check saved more than ten minutes ago and
-- never started («failed: stuck_timeout»); their owners can still start them again.
create or replace function public.fail_stuck_submissions()
returns int language plpgsql security definer set search_path = public as $$
declare _n int;
begin
  update public.submissions
  set status = 'failed',
      error_message = 'code:stuck_timeout'
  where status in ('queued', 'extracting', 'transcribing', 'analyzing')
    and coalesce(heartbeat_at, created_at) < now() - interval '10 minutes'
    and not is_demo;
  get diagnostics _n = row_count;
  return _n;
end $$;
revoke all on function public.fail_stuck_submissions() from public, anon, authenticated;

create or replace function public.media_retention_candidates(_limit int default 100)
returns table (id uuid, user_id uuid) language sql stable security definer set search_path = '' as $$
  select s.id, s.user_id
  from public.submissions s
  left join public.promotions p on p.id = s.promotion_id
  left join public.org_settings o on o.org_id = p.org_id
  where s.media_deleted_at is null and not s.is_demo
    and (s.analyzed_at is not null or s.status = 'failed')
    and (
      -- personal creators: 24 h, as before
      (p.org_id is null and coalesce(s.analyzed_at, s.created_at) < now() - interval '24 hours')
      or
      -- organisations: only versions of promotions never submitted, after media_retention.unsubmitted_hours
      (p.org_id is not null and p.submitted_at is null and p.review_status = 'draft'
        and not exists (select 1 from public.review_decisions d where d.promotion_id = p.id)
        and coalesce(s.analyzed_at, s.created_at) < now() - make_interval(hours => coalesce((o.media_retention->>'unsubmitted_hours')::int, 24)))
    )
  order by coalesce(s.analyzed_at, s.created_at)
  limit _limit
$$;
revoke all on function public.media_retention_candidates(int) from public, anon, authenticated;
grant execute on function public.media_retention_candidates(int) to service_role;

create or replace function public.workspace_overview(_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare _role public.org_role;
begin
  _role := public.org_role_of(_org, auth.uid());
  if _role is null or _role not in ('owner', 'admin', 'compliance_lead', 'viewer') then raise exception 'code:forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'by_status', coalesce((select jsonb_object_agg(review_status, n) from (
        select review_status, count(*) n from public.promotions where org_id = _org group by 1) x), '{}'::jsonb),
    'unassigned', (select count(*) from public.promotions where org_id = _org and review_status in ('pending_review', 'in_review') and assigned_reviewer_id is null),
    'overdue', (select count(*) from public.promotions where org_id = _org and review_status in ('pending_review', 'in_review', 'escalated')
                and deadline_at is not null and deadline_at < now()),
    'advertisements', (select count(*) from public.promotions where org_id = _org),
    'versions', (select count(*) from public.submissions s join public.promotions p on p.id = s.promotion_id where p.org_id = _org),
    'analysis_runs', (select count(*) from public.analysis_runs r join public.submissions s on s.id = r.submission_id
                      join public.promotions p on p.id = s.promotion_id where p.org_id = _org),
    'partner_submissions', (select count(*) from public.promotions where org_id = _org and partner_link_id is not null),
    'workload', coalesce((select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'name', coalesce(m.display_name, m.email), 'role', m.role,
        'open', (select count(*) from public.promotions x where x.org_id = _org and x.assigned_reviewer_id = m.user_id
                 and x.review_status in ('pending_review', 'in_review', 'escalated', 'conditionally_approved'))) order by m.role)
      from public.org_members m where m.org_id = _org and m.role in ('owner', 'admin', 'reviewer', 'compliance_lead')), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'brand', c.brand, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
        'ads', (select count(*) from public.promotions x where x.campaign_id = c.id),
        'approved', (select count(*) from public.promotions x where x.campaign_id = c.id and x.review_status = 'approved'),
        'in_review', (select count(*) from public.promotions x where x.campaign_id = c.id and x.review_status in ('pending_review', 'in_review', 'escalated')),
        'products', coalesce((select jsonb_agg(distinct pr.name_ar) from public.promotions x join public.products pr on pr.id = x.product_id
                              where x.campaign_id = c.id), '[]'::jsonb)) order by c.created_at desc)
      from public.campaigns c where c.org_id = _org), '[]'::jsonb),
    'recent_decisions', coalesce((select jsonb_agg(row_to_json(d)) from (
        select d.promotion_id, p.title, d.decision, d.created_at from public.review_decisions d join public.promotions p on p.id = d.promotion_id
        where p.org_id = _org order by d.created_at desc limit 8) d), '[]'::jsonb)
  );
end $$;
revoke all on function public.workspace_overview(uuid) from public, anon;
grant execute on function public.workspace_overview(uuid) to authenticated;
drop function if exists public.review_overdue(public.promotion_review_status, timestamptz, timestamptz, integer, integer[]);
delete from supabase_migrations.schema_migrations where version = '20261225100000';
