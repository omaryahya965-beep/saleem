-- Two rules that gave wrong answers (functions only: no table, no row is changed by this migration).
--
-- 1. The watchdog failed checks that nobody had started. A saved check stays `queued` until its owner presses «start»:
--    no worker ever claimed it (attempts 0, no heartbeat). It is not stuck, yet after ten minutes it became
--    «failed: stuck_timeout», e.g. every sample of the individual demo. A check that was claimed at least once, or
--    left `queued`, is still failed after ten minutes without a heartbeat. Same signature, grants and schedule.
create or replace function public.fail_stuck_submissions()
returns int language plpgsql security definer set search_path = public as $$
declare _n int;
begin
  update public.submissions
  set status = 'failed',
      error_message = 'code:stuck_timeout'
  where status in ('queued', 'extracting', 'transcribing', 'analyzing')
    and not (status = 'queued' and heartbeat_at is null and attempts = 0)
    and coalesce(heartbeat_at, created_at) < now() - interval '10 minutes'
    and not is_demo;
  get diagnostics _n = row_count;
  return _n;
end $$;
revoke all on function public.fail_stuck_submissions() from public, anon, authenticated;

--    The file of a check nobody started is still deleted on time: until now that depended on the watchdog failing it.
--    Unchanged otherwise (20261117030100): the same ages, the same protected versions. A written ad has no file.
create or replace function public.media_retention_candidates(_limit int default 100)
returns table (id uuid, user_id uuid) language sql stable security definer set search_path = '' as $$
  select s.id, s.user_id
  from public.submissions s
  left join public.promotions p on p.id = s.promotion_id
  left join public.org_settings o on o.org_id = p.org_id
  where s.media_deleted_at is null and not s.is_demo
    and (s.analyzed_at is not null or s.status = 'failed'
         or (s.kind <> 'text' and s.status = 'queued' and s.heartbeat_at is null and s.attempts = 0))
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

-- 2. One meaning of «overdue» for an open review: its deadline has passed, or it has waited longer than the
--    organisation's review period (working days, Riyadh dates). The review queue already said so; the counters looked at
--    the deadline only. The browser applies the same rule (frontend/src/lib/overdue.ts): change both together.
create or replace function public.review_overdue(_status public.promotion_review_status, _deadline timestamptz, _submitted timestamptz, _sla integer, _weekend integer[])
returns boolean language sql stable set search_path = '' as $$
  select _status in ('pending_review', 'in_review', 'escalated')
     and (coalesce(_deadline < now(), false)
          or coalesce(public.business_days_between(_submitted, now(), coalesce(_weekend, '{5,6}')) > coalesce(_sla, 3), false))
$$;
revoke all on function public.review_overdue(public.promotion_review_status, timestamptz, timestamptz, integer, integer[]) from public, anon, authenticated;

-- The home's counters, unchanged except «overdue».
create or replace function public.workspace_overview(_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare _role public.org_role; _sla integer; _weekend integer[];
begin
  _role := public.org_role_of(_org, auth.uid());
  if _role is null or _role not in ('owner', 'admin', 'compliance_lead', 'viewer') then raise exception 'code:forbidden' using errcode = '42501'; end if;
  select review_sla_business_days, weekend_days into _sla, _weekend from public.org_settings where org_id = _org;
  return jsonb_build_object(
    'by_status', coalesce((select jsonb_object_agg(review_status, n) from (
        select review_status, count(*) n from public.promotions where org_id = _org group by 1) x), '{}'::jsonb),
    'unassigned', (select count(*) from public.promotions where org_id = _org and review_status in ('pending_review', 'in_review') and assigned_reviewer_id is null),
    'overdue', (select count(*) from public.promotions where org_id = _org
                and public.review_overdue(review_status, deadline_at, submitted_at, _sla, _weekend)),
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
