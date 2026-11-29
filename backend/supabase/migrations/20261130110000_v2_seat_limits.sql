-- Final polish (BE): seat limits enforced on the server, concurrency-safe partner-link limits, plan-gated risk
-- acceptance and company policies, and an honest plan catalogue (features that are not real are no longer claimed).
-- Additive: new functions and triggers, redefined functions keep their signatures. Rollback:
-- rollbacks/20261130110000_v2_seat_limits.down.sql. Tests: p23_seat_limits, p24_entitlements.
--
-- Seat model (documented in SALEEM_BUSINESS_MODEL.md §3):
--   * a seat = an ACTIVE INTERNAL member (owner, admin, compliance_lead, reviewer, legal, creator, viewer).
--     External partners (external_uploader / external_reviewer) never take a seat; partner links have their own
--     plan limit (partner_links).
--   * the limit is plans.seats of the organisation's effective plan; while a downgrade is scheduled, the smaller of
--     the current and the scheduled plan applies to NEW seats (so the team cannot grow past the plan it is moving to).
--     NULL = no plan cap (enterprise contract).
--   * an open invitation (internal role, not accepted, not revoked, not expired) reserves a seat, so owners cannot
--     hand out more invitations than seats. Exception: demo sandbox organisations, where visitors' invitations do not
--     reserve seats (the next visitor's demo must keep working; visitor rows are purged after 24 h anyway).
--   * enforced by BEFORE triggers on org_invites (insert) and org_members (insert, and updates that turn a row into a
--     seat: external → internal role, pending → active), so every path is covered: create_org_invite,
--     accept_org_invite, set_org_member_role, decide_partner_access and any future RPC.
--   * existing members are never removed: an organisation already over its limit (legacy data, a lapsed
--     subscription) keeps everyone and simply cannot add seats until it is under the limit or upgrades.
--   * a plan change (downgrade, or a checkout from a lapsed/legacy state) onto a plan with fewer seats than the
--     active members is refused with code:seats_over_limit (remove members first, or choose a larger plan).
--   * only end-user writes are checked (session role `authenticated`, i.e. PostgREST requests). The service role
--     (demo seed, edge functions, maintenance) is trusted, like the enabled-roles trigger (D241).
--   * concurrency: every seat check takes pg_advisory_xact_lock(hashtext('org_seats'), hashtext(org)) before
--     counting, in the same transaction as the write. Two simultaneous invitations or acceptances for the last seat
--     are serialised; the second one counts after the first committed and is refused.
-- Error: `code:seat_limit` (SQLSTATE P0001); DETAIL carries {"used","reserved","limit"} for the UI.

-- ---- 1. Seat accounting ---------------------------------------------------------------------------------------------
create or replace function public.org_seat_lock(_org uuid)
returns void language sql volatile security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtext('org_seats'), hashtext(_org::text))
$$;

-- The seat limit that applies to new seats: the effective plan's seats, or the smaller scheduled plan's. NULL = no cap.
create or replace function public.org_seat_limit(_org uuid)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare _s public.subscriptions; _cur int; _cur_null boolean; _next int; _next_null boolean;
begin
  select p.seats, p.seats is null into _cur, _cur_null from public.plans p where p.id = public.effective_plan(null, _org);
  _s := public.live_subscription(null, _org);
  if _s.id is not null and _s.scheduled_plan_id is not null then
    select p.seats, p.seats is null into _next, _next_null from public.plans p where p.id = _s.scheduled_plan_id;
    if coalesce(_cur_null, true) then return case when coalesce(_next_null, true) then null else _next end; end if;
    if coalesce(_next_null, true) then return _cur; end if;
    return least(_cur, _next);
  end if;
  return case when coalesce(_cur_null, true) then null else _cur end;
end $$;

-- VOLATILE on purpose: called after the seat lock, each call takes a fresh snapshot and sees rows committed by the
-- transaction that held the lock before.
create or replace function public.org_seats_used(_org uuid, _except_user uuid default null)
returns integer language sql volatile security definer set search_path = '' as $$
  select count(*)::int from public.org_members m
  where m.org_id = _org and m.access_status = 'active' and m.role not in ('external_uploader', 'external_reviewer')
    and (_except_user is null or m.user_id <> _except_user)
$$;

create or replace function public.org_seats_reserved(_org uuid)
returns integer language sql volatile security definer set search_path = '' as $$
  select case when exists (select 1 from public.demo_sandbox_orgs d where d.org_id = _org) then 0 else (
    select count(distinct lower(i.email))::int from public.org_invites i
    where i.org_id = _org and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
      and i.role not in ('external_uploader', 'external_reviewer')
      and not exists (select 1 from public.org_members m join auth.users u on u.id = m.user_id
                      where m.org_id = _org and lower(u.email) = lower(i.email) and m.access_status = 'active'
                        and m.role not in ('external_uploader', 'external_reviewer'))) end
$$;

create or replace function public.seat_limit_error(_used int, _reserved int, _limit int)
returns void language plpgsql volatile set search_path = '' as $$
begin
  raise exception 'code:seat_limit' using errcode = 'P0001',
    detail = jsonb_build_object('used', _used, 'reserved', _reserved, 'limit', _limit)::text,
    hint = 'The plan''s seat limit is reached: remove a member, revoke an invitation or upgrade the plan.';
end $$;

-- End-user writes only (PostgREST sets the session role); the service role and maintenance sessions are trusted.
create or replace function public.seat_check_applies()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(current_setting('role', true), 'none') = 'authenticated'
$$;

-- ---- 2. Triggers ----------------------------------------------------------------------------------------------------
create or replace function public.org_invites_seat_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare _limit int; _used int; _reserved int;
begin
  if not public.seat_check_applies() or new.role in ('external_uploader', 'external_reviewer') then return new; end if;
  -- Re-inviting someone who already holds a seat (a role change by invitation) takes no new seat.
  if exists (select 1 from public.org_members m join auth.users u on u.id = m.user_id
             where m.org_id = new.org_id and lower(u.email) = lower(new.email) and m.access_status = 'active'
               and m.role not in ('external_uploader', 'external_reviewer')) then return new; end if;
  perform public.org_seat_lock(new.org_id);
  _limit := public.org_seat_limit(new.org_id);
  if _limit is null then return new; end if;
  _used := public.org_seats_used(new.org_id);
  _reserved := public.org_seats_reserved(new.org_id);
  -- A second open invitation to the same address does not take a second seat.
  if exists (select 1 from public.org_invites i where i.org_id = new.org_id and lower(i.email) = lower(new.email)
             and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
             and i.role not in ('external_uploader', 'external_reviewer'))
     and not exists (select 1 from public.demo_sandbox_orgs d where d.org_id = new.org_id) then
    _reserved := _reserved - 1;
  end if;
  if _used + _reserved + 1 > _limit then perform public.seat_limit_error(_used, _reserved, _limit); end if;
  return new;
end $$;

create or replace function public.org_members_seat_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare _limit int; _used int;
begin
  if not public.seat_check_applies() then return new; end if;
  if new.role in ('external_uploader', 'external_reviewer') or new.access_status <> 'active' then return new; end if;
  if tg_op = 'UPDATE' and old.role not in ('external_uploader', 'external_reviewer') and old.access_status = 'active' then
    return new;  -- already a seat (internal role change)
  end if;
  -- INSERT … ON CONFLICT (accept_org_invite) for someone who already holds a seat: no new seat.
  if tg_op = 'INSERT' and exists (select 1 from public.org_members m where m.org_id = new.org_id and m.user_id = new.user_id
                                  and m.access_status = 'active' and m.role not in ('external_uploader', 'external_reviewer')) then
    return new;
  end if;
  perform public.org_seat_lock(new.org_id);
  _limit := public.org_seat_limit(new.org_id);
  if _limit is null then return new; end if;
  -- The invitation being accepted reserved this seat; members alone decide here.
  _used := public.org_seats_used(new.org_id, new.user_id);
  if _used + 1 > _limit then perform public.seat_limit_error(_used, 0, _limit); end if;
  return new;
end $$;

revoke all on function public.org_seat_lock(uuid), public.org_seats_used(uuid, uuid), public.org_seats_reserved(uuid),
  public.seat_limit_error(int, int, int), public.org_invites_seat_guard(), public.org_members_seat_guard()
  from public, anon, authenticated;
revoke all on function public.org_seat_limit(uuid), public.seat_check_applies() from public, anon;
grant execute on function public.org_seat_limit(uuid), public.seat_check_applies() to authenticated, service_role;
grant execute on function public.org_seat_lock(uuid), public.org_seats_used(uuid, uuid), public.org_seats_reserved(uuid)
  to service_role;

drop trigger if exists org_invites_seat_guard on public.org_invites;
create trigger org_invites_seat_guard before insert on public.org_invites
  for each row execute function public.org_invites_seat_guard();
drop trigger if exists org_members_seat_guard on public.org_members;
create trigger org_members_seat_guard before insert or update of role, access_status on public.org_members
  for each row execute function public.org_members_seat_guard();

-- ---- 3. Partner-link limit: concurrency-safe and also on reactivation ---------------------------------------------
-- create_partner_link(_v2) check plan_feature('partner_links') without a lock, and set_partner_link_active /
-- update_partner_link (extending an expired link) could bring a link back above the plan limit. This trigger checks
-- every transition into "live" (active and not expired) under a per-organisation lock.
create or replace function public.partner_links_plan_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare _cap jsonb; _n int;
begin
  if not public.seat_check_applies() then return new; end if;
  if not new.active or (new.expires_at is not null and new.expires_at <= now()) then return new; end if;
  if tg_op = 'UPDATE' and old.active and (old.expires_at is null or old.expires_at > now()) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('partner_links'), hashtext(new.org_id::text));
  select p.features -> 'partner_links' into _cap from public.plans p where p.id = public.effective_plan(null, new.org_id);
  if _cap is not null and jsonb_typeof(_cap) = 'null' then return new; end if;
  select count(*) into _n from public.partner_links l
   where l.org_id = new.org_id and l.id <> new.id and l.active and (l.expires_at is null or l.expires_at > now());
  if _n >= coalesce((_cap #>> '{}')::int, 0) then raise exception 'code:plan_limit' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function public.partner_links_plan_guard() from public, anon, authenticated;
drop trigger if exists partner_links_plan_guard on public.partner_links;
create trigger partner_links_plan_guard before insert or update of active, expires_at on public.partner_links
  for each row execute function public.partner_links_plan_guard();

-- ---- 4. Plan-gated organisation features ---------------------------------------------------------------------------
-- Risk acceptance and company policies are plan features too (Team and up; a lapsed organisation on the free
-- allowance loses them, its data stays readable). API and analytics were already gated (C4).
create or replace function public.org_feature(_org uuid, _key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.features->>_key = 'true' from public.org_settings s where s.org_id = _org), false)
     and (case _key when 'api' then public.plan_feature(_org, 'api')
                    when 'analytics' then public.plan_feature(_org, 'analytics')
                    when 'risk_acceptance' then public.plan_feature(_org, 'risk_acceptance')
                    when 'internal_rules' then public.plan_feature(_org, 'company_rules')
                    else true end)
$$;

-- ---- 5. Honest catalogue (entitlement audit, SALEEM_BUSINESS_MODEL.md §3) -----------------------------------------
--   * priority: no queue or priority lane exists (every analysis starts at once) → false everywhere, no longer claimed.
--   * full_history, version_compare_export: history, version comparison and the printable compliance log are
--     available on every plan; they are not plan differentiators → true everywhere.
--   * team: risk acceptance (now gated) and audit-log export (the CSV of the audit log owners/admins can read) are
--     included from Team.
update public.plans set features = features || '{"priority": false, "full_history": true, "version_compare_export": true}'::jsonb
 where id in ('free', 'creator', 'creator_pro', 'team', 'business', 'enterprise', 'agency');
update public.plans set features = features || '{"risk_acceptance": true, "audit_export": true}'::jsonb where id = 'team';

-- ---- 6. Plan changes respect seats ----------------------------------------------------------------------------------
create or replace function public.simulate_checkout(_plan text, _interval text, _org uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _uid uuid := auth.uid(); p public.plans; cur public.subscriptions; curp public.plans; _amount numeric;
  _kind text; e public.billing_events; _len interval; _used int;
begin
  perform public.billing_subject_guard(_org);
  if _interval not in ('month', 'year') then raise exception 'code:invalid_interval' using errcode = 'P0001'; end if;
  select * into p from public.plans where id = _plan;
  if p.id is null or not p.is_public then raise exception 'code:plan_not_available' using errcode = 'P0001'; end if;
  if p.contact_sales then raise exception 'code:contact_sales' using errcode = 'P0001'; end if;
  if p.audience is distinct from (case when _org is null then 'individual' else 'business' end) then
    raise exception 'code:plan_audience' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('billing'), hashtext(coalesce(_org, _uid)::text));
  cur := public.live_subscription(_uid, _org);
  _amount := case _interval when 'month' then p.price_monthly_sar else p.price_yearly_sar end;
  _len := case _interval when 'month' then interval '1 month' else interval '1 year' end;

  if cur.id is not null then
    select * into curp from public.plans where id = cur.plan_id;
    if cur.plan_id = _plan and cur."interval" = _interval and cur.status <> 'trialing' then
      raise exception 'code:already_on_plan' using errcode = 'P0001';
    end if;
  end if;

  -- Seats: the team must fit the plan it moves to (members are never removed automatically).
  if _org is not null and p.seats is not null then
    perform public.org_seat_lock(_org);
    _used := public.org_seats_used(_org);
    if _used > p.seats then
      raise exception 'code:seats_over_limit' using errcode = 'P0001',
        detail = jsonb_build_object('used', _used, 'limit', p.seats, 'plan', p.id)::text;
    end if;
  end if;

  if coalesce(_amount, 0) = 0 then
    -- The free plan: nothing to pay. From a paid plan it is a downgrade at period end; otherwise nothing changes.
    if cur.id is null then raise exception 'code:already_on_plan' using errcode = 'P0001'; end if;
    _kind := 'downgrade';
  elsif cur.id is null or cur.status = 'trialing' then
    _kind := 'checkout';
  elsif p.price_monthly_sar > coalesce(curp.price_monthly_sar, 0)
     or (p.price_monthly_sar = coalesce(curp.price_monthly_sar, 0) and _interval = 'year' and cur."interval" = 'month') then
    _kind := 'upgrade';
  else
    _kind := 'downgrade';
  end if;

  if _kind = 'downgrade' then
    update public.subscriptions set scheduled_plan_id = _plan, scheduled_interval = _interval, cancel_at_period_end = false,
      updated_at = now() where id = cur.id returning * into cur;
    e := public.billing_record(cur.id, 'downgrade', 0, jsonb_build_object('from_plan', curp.id, 'scheduled_plan', _plan,
      'scheduled_interval', _interval, 'effective_at', cur.current_period_end));
  else
    -- Upgrades and checkouts apply now and start a new period (the simulation does not prorate).
    if cur.id is not null then
      update public.subscriptions set plan_id = _plan, "interval" = _interval, status = 'active', current_period_start = now(),
        current_period_end = now() + _len, trial_ends_at = null, cancel_at_period_end = false, scheduled_plan_id = null,
        scheduled_interval = null, updated_at = now() where id = cur.id returning * into cur;
    else
      insert into public.subscriptions (user_id, org_id, plan_id, status, "interval", current_period_start, current_period_end)
      values (case when _org is null then _uid end, _org, _plan, 'active', _interval, now(), now() + _len) returning * into cur;
    end if;
    if _org is null then update public.profiles set plan_id = _plan where id = _uid; end if;
    e := public.billing_record(cur.id, _kind, _amount, jsonb_build_object('plan', _plan, 'interval', _interval,
      'from_plan', curp.id, 'period_end', cur.current_period_end));
  end if;
  insert into public.audit_events (actor, action, target_table, target_id, meta)
  values (_uid, 'billing.' || _kind, 'subscriptions', cur.id::text, jsonb_build_object('org_id', _org, 'plan', _plan, 'interval', _interval, 'simulated', true));
  return jsonb_build_object('subscription', to_jsonb(cur), 'invoice', to_jsonb(e));
end $$;

-- my_subscription: unchanged keys plus entitlements.seat_limit (the limit for new seats, scheduled downgrade
-- included) and entitlements.seats_reserved (open invitations); members of a sandbox see reserved = 0.
create or replace function public.my_subscription(_org uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare _uid uuid := auth.uid(); _plan text; p public.plans; s public.subscriptions; _manage boolean; _usage jsonb := '{}'::jsonb;
  c text; _seats int; _reserved int := 0; _limit int;
begin
  if _uid is null then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _org is not null then
    if not public.is_org_member(_org) then raise exception 'code:forbidden' using errcode = '42501'; end if;
    _manage := public.org_can(_org, 'manage_settings') = 'yes';
    select count(*) into _seats from public.org_members m
     where m.org_id = _org and m.access_status = 'active' and m.role not in ('external_uploader', 'external_reviewer');
    _reserved := public.org_seats_reserved(_org);
    _limit := public.org_seat_limit(_org);
  else
    _manage := true; _seats := 1; _limit := 1;
  end if;
  _plan := public.effective_plan(_uid, _org);
  select * into p from public.plans where id = _plan;
  s := public.live_subscription(_uid, _org);
  foreach c in array array['analysis', 'ask', 'script', 'correction', 'voice', 'rule_draft', 'rule_test'] loop
    _usage := _usage || jsonb_build_object(c, jsonb_build_object('used', public.ai_used(c, _uid, _org), 'limit', public.ai_limit(c, _uid, _org)));
  end loop;
  return jsonb_build_object(
    'plan', jsonb_build_object('id', p.id, 'name_ar', p.name_ar, 'name_en', p.name_en, 'audience', p.audience,
      'price_monthly_sar', p.price_monthly_sar, 'price_yearly_sar', p.price_yearly_sar, 'seats', p.seats),
    'subscription', case when s.id is null then null
      when _manage then jsonb_build_object('id', s.id, 'status', s.status, 'interval', s."interval",
        'current_period_start', s.current_period_start, 'current_period_end', s.current_period_end,
        'cancel_at_period_end', s.cancel_at_period_end, 'trial_ends_at', s.trial_ends_at,
        'scheduled_plan', s.scheduled_plan_id, 'scheduled_interval', s.scheduled_interval, 'simulated', s.simulated)
      else jsonb_build_object('status', s.status, 'current_period_end', s.current_period_end, 'simulated', s.simulated) end,
    'entitlements', jsonb_build_object('limits', p.limits, 'features', p.features, 'seats', p.seats, 'seats_used', _seats,
      'seats_reserved', _reserved, 'seat_limit', _limit),
    'usage', _usage,
    'can_manage', _manage);
end $$;
revoke all on function public.my_subscription(uuid) from public, anon;
grant execute on function public.my_subscription(uuid) to authenticated;
revoke all on function public.simulate_checkout(text, text, uuid) from public, anon;
grant execute on function public.simulate_checkout(text, text, uuid) to authenticated;
