-- Rollback of 20261130110000_v2_seat_limits (final polish, BE). Seat limits, the partner-link trigger and the plan
-- gates on risk acceptance / company policies are removed; org_feature, simulate_checkout and my_subscription go back
-- to their 20261129110000_v2_subscriptions definitions; the plan catalogue's features go back to the C4 values.
-- Members, invitations and subscriptions are data and stay as they are.
begin;
drop trigger if exists org_invites_seat_guard on public.org_invites;
drop trigger if exists org_members_seat_guard on public.org_members;
drop trigger if exists partner_links_plan_guard on public.partner_links;
drop function if exists public.org_invites_seat_guard();
drop function if exists public.org_members_seat_guard();
drop function if exists public.partner_links_plan_guard();
drop function if exists public.seat_limit_error(int, int, int);
drop function if exists public.seat_check_applies();
drop function if exists public.org_seats_reserved(uuid);
drop function if exists public.org_seats_used(uuid, uuid);
drop function if exists public.org_seat_limit(uuid);
drop function if exists public.org_seat_lock(uuid);

-- Catalogue features as seeded by C4.
update public.plans set features = features || '{"priority": false, "full_history": false, "version_compare_export": false}'::jsonb where id = 'free';
update public.plans set features = features || '{"priority": false, "version_compare_export": false}'::jsonb where id = 'creator';
update public.plans set features = features || '{"priority": true}'::jsonb where id in ('creator_pro', 'business', 'enterprise', 'agency');
update public.plans set features = features || '{"priority": false, "risk_acceptance": false, "audit_export": false}'::jsonb where id = 'team';

-- Definitions from 20261129110000_v2_subscriptions.sql.
create or replace function public.org_feature(_org uuid, _key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.features->>_key = 'true' from public.org_settings s where s.org_id = _org), false)
     and (case _key when 'api' then public.plan_feature(_org, 'api')
                    when 'analytics' then public.plan_feature(_org, 'analytics')
                    else true end)
$$;

create or replace function public.my_subscription(_org uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare _uid uuid := auth.uid(); _plan text; p public.plans; s public.subscriptions; _manage boolean; _usage jsonb := '{}'::jsonb;
  c text; _seats int;
begin
  if _uid is null then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _org is not null then
    if not public.is_org_member(_org) then raise exception 'code:forbidden' using errcode = '42501'; end if;
    _manage := public.org_can(_org, 'manage_settings') = 'yes';
    select count(*) into _seats from public.org_members m
     where m.org_id = _org and m.access_status = 'active' and m.role not in ('external_uploader', 'external_reviewer');
  else
    _manage := true; _seats := 1;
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
    'entitlements', jsonb_build_object('limits', p.limits, 'features', p.features, 'seats', p.seats, 'seats_used', _seats),
    'usage', _usage,
    'can_manage', _manage);
end $$;
revoke all on function public.my_subscription(uuid) from public, anon;
grant execute on function public.my_subscription(uuid) to authenticated;

create or replace function public.simulate_checkout(_plan text, _interval text, _org uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _uid uuid := auth.uid(); p public.plans; cur public.subscriptions; curp public.plans; _amount numeric;
  _kind text; e public.billing_events; _len interval;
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
revoke all on function public.simulate_checkout(text, text, uuid) from public, anon;
grant execute on function public.simulate_checkout(text, text, uuid) to authenticated;
commit;
