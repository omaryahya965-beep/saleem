-- Transformation C4 (D231): subscriptions, plans, simulated billing and plan entitlements.
-- Builds on the existing `plans` table and `profiles.plan_id` (no second plan system). Nothing here charges money or
-- stores card data: every billing row is `simulated`. Rollback: rollbacks/20261129110000_v2_subscriptions.down.sql.
--
-- Entitlement model:
--   * personal subject (user, no org): the live personal subscription, else the individual demo (creator), else
--     profiles.plan_id (default free). profiles.plan_id mirrors personal plan changes for legacy readers.
--   * organisation: the live org subscription; an org that never had one is a legacy org and is treated as `team`
--     active; an org whose subscription lapsed (expired/canceled) falls back to the `free` allowance (read access
--     to its data is unchanged).
--   * limits are per calendar month and enforced by ai_reserve (C1). Features are checked by plan_feature /
--     plan_allows where gated (API keys, webhooks, analytics, partner-link count).

-- ---- 1. Plans -----------------------------------------------------------------------------------------------------
alter table public.plans
  add column if not exists audience text,
  add column if not exists price_monthly_sar numeric null,
  add column if not exists price_yearly_sar numeric null,
  add column if not exists seats int null,
  add column if not exists limits jsonb not null default '{}'::jsonb,
  add column if not exists features jsonb not null default '{}'::jsonb,
  add column if not exists is_public boolean not null default false,
  add column if not exists contact_sales boolean not null default false,
  add column if not exists tagline_ar text,
  add column if not exists tagline_en text;
alter table public.plans drop constraint if exists plans_audience_check;
alter table public.plans add constraint plans_audience_check check (audience in ('individual', 'business'));

-- Prices in SAR excluding 15% VAT; yearly = 10 × monthly. In `limits`, a JSON null means "no plan cap" (enterprise,
-- custom contract); a missing capability means 0. image/video are 0 everywhere: no generation provider is configured.
-- `features.fix`/`studio` = "limited" on free: the monthly limits (3) let a free user try them.
insert into public.plans (id, name_ar, name_en, monthly_checks, max_clip_seconds, max_batch, orgs_allowed, sort, audience,
  price_monthly_sar, price_yearly_sar, seats, limits, features, is_public, contact_sales, tagline_ar, tagline_en) values
  ('free', 'مجاني', 'Free', 5, 90, 5, false, 1, 'individual', 0, 0, 1,
   '{"analysis":5,"ask":20,"script":3,"correction":3,"voice":3,"image":0,"video":0,"rule_draft":0,"rule_test":0}',
   '{"checks":["text","image","video","pdf"],"reports":true,"fix":"limited","studio":"limited","full_history":false,"priority":false,"version_compare_export":false,"review_workflow":false,"company_rules":false,"partner_links":0,"api":false,"webhooks":false,"analytics":false,"risk_acceptance":false,"audit_export":false,"dedicated_rule_packs":false,"sla":false}',
   true, false, 'لتجربة فحص إعلاناتك قبل النشر', 'Try checking your ads before you publish'),
  ('creator', 'صانع محتوى', 'Creator', 60, 90, 20, false, 2, 'individual', 89, 890, 1,
   '{"analysis":60,"ask":200,"script":30,"correction":30,"voice":30,"image":0,"video":0,"rule_draft":0,"rule_test":0}',
   '{"checks":["text","image","video","pdf"],"reports":true,"fix":true,"studio":true,"full_history":true,"priority":false,"version_compare_export":false,"review_workflow":false,"company_rules":false,"partner_links":0,"api":false,"webhooks":false,"analytics":false,"risk_acceptance":false,"audit_export":false,"dedicated_rule_packs":false,"sla":false}',
   true, false, 'لصنّاع المحتوى الذين ينشرون إعلانات بانتظام', 'For creators who publish ads regularly'),
  ('creator_pro', 'احترافي', 'Pro', 200, 90, 20, false, 3, 'individual', 229, 2290, 1,
   '{"analysis":200,"ask":600,"script":100,"correction":100,"voice":100,"image":0,"video":0,"rule_draft":0,"rule_test":0}',
   '{"checks":["text","image","video","pdf"],"reports":true,"fix":true,"studio":true,"full_history":true,"priority":true,"version_compare_export":true,"review_workflow":false,"company_rules":false,"partner_links":0,"api":false,"webhooks":false,"analytics":false,"risk_acceptance":false,"audit_export":false,"dedicated_rule_packs":false,"sla":false}',
   true, false, 'للمحترفين والمستقلين بحجم عمل أكبر', 'For professionals and freelancers with a larger workload'),
  ('team', 'فريق', 'Team', 300, 90, 20, true, 4, 'business', 1190, 11900, 5,
   '{"analysis":300,"ask":500,"script":100,"correction":100,"voice":100,"image":0,"video":0,"rule_draft":30,"rule_test":100}',
   '{"checks":["text","image","video","pdf"],"reports":true,"fix":true,"studio":true,"full_history":true,"priority":false,"version_compare_export":true,"review_workflow":true,"company_rules":true,"partner_links":2,"api":false,"webhooks":false,"analytics":false,"risk_acceptance":false,"audit_export":false,"dedicated_rule_packs":false,"sla":false}',
   true, false, 'لفرق التسويق الصغيرة: مراجعة واعتماد وقواعد الشركة', 'For small marketing teams: review, approval and company rules'),
  ('business', 'أعمال', 'Business', 1500, 90, 20, true, 5, 'business', 3490, 34900, 20,
   '{"analysis":1500,"ask":2000,"script":400,"correction":400,"voice":400,"image":0,"video":0,"rule_draft":100,"rule_test":400}',
   '{"checks":["text","image","video","pdf"],"reports":true,"fix":true,"studio":true,"full_history":true,"priority":true,"version_compare_export":true,"review_workflow":true,"company_rules":true,"partner_links":null,"api":true,"webhooks":true,"analytics":true,"risk_acceptance":true,"audit_export":true,"dedicated_rule_packs":false,"sla":false}',
   true, false, 'للشركات والوكالات: شركاء بلا حد وواجهة برمجية وتحليلات', 'For companies and agencies: unlimited partners, API and analytics'),
  ('enterprise', 'مؤسسات', 'Enterprise', 0, 90, 20, true, 6, 'business', null, null, null,
   '{"analysis":null,"ask":null,"script":null,"correction":null,"voice":null,"image":0,"video":0,"rule_draft":null,"rule_test":null}',
   '{"checks":["text","image","video","pdf"],"reports":true,"fix":true,"studio":true,"full_history":true,"priority":true,"version_compare_export":true,"review_workflow":true,"company_rules":true,"partner_links":null,"api":true,"webhooks":true,"analytics":true,"risk_acceptance":true,"audit_export":true,"dedicated_rule_packs":true,"sla":true}',
   true, true, 'للجهات الكبيرة: حزم قواعد مخصصة واتفاقية مستوى خدمة', 'For large organisations: dedicated rule packs and an SLA')
on conflict (id) do update set name_ar = excluded.name_ar, name_en = excluded.name_en, monthly_checks = excluded.monthly_checks,
  max_batch = excluded.max_batch, orgs_allowed = excluded.orgs_allowed, sort = excluded.sort, audience = excluded.audience,
  price_monthly_sar = excluded.price_monthly_sar, price_yearly_sar = excluded.price_yearly_sar, seats = excluded.seats,
  limits = excluded.limits, features = excluded.features, is_public = excluded.is_public, contact_sales = excluded.contact_sales,
  tagline_ar = excluded.tagline_ar, tagline_en = excluded.tagline_en;
-- Legacy `agency` (v1): kept for compatibility, not public, business entitlements.
update public.plans a set audience = 'business', limits = b.limits, features = b.features, seats = b.seats,
  price_monthly_sar = b.price_monthly_sar, price_yearly_sar = b.price_yearly_sar, is_public = false, contact_sales = false,
  monthly_checks = b.monthly_checks, sort = 9
from public.plans b where a.id = 'agency' and b.id = 'business';
-- Plans are reference data: readable by everyone, written by migrations only.
revoke insert, update, delete, truncate on public.plans from anon, authenticated;

-- ---- 2. Subscriptions and billing events --------------------------------------------------------------------------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references auth.users(id) on delete cascade,
  org_id uuid null references public.organizations(id) on delete cascade,
  plan_id text not null references public.plans(id),
  status text not null check (status in ('trialing', 'active', 'past_due', 'canceled', 'expired')),
  "interval" text not null default 'month' check ("interval" in ('month', 'year')),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  trial_ends_at timestamptz null,
  -- A downgrade applies at period end (also recorded in the billing event's meta.scheduled_plan).
  scheduled_plan_id text null references public.plans(id),
  scheduled_interval text null check (scheduled_interval in ('month', 'year')),
  simulated boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_one_subject check (num_nonnulls(user_id, org_id) = 1)
);
create unique index if not exists subscriptions_live_org on public.subscriptions (org_id)
  where org_id is not null and status in ('trialing', 'active', 'past_due');
create unique index if not exists subscriptions_live_user on public.subscriptions (user_id)
  where user_id is not null and status in ('trialing', 'active', 'past_due');
create index if not exists subscriptions_org_idx on public.subscriptions (org_id);
create index if not exists subscriptions_user_idx on public.subscriptions (user_id);
create index if not exists subscriptions_plan_idx on public.subscriptions (plan_id);
create index if not exists subscriptions_scheduled_plan_idx on public.subscriptions (scheduled_plan_id);

create sequence if not exists public.billing_invoice_seq;
create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  kind text not null check (kind in ('checkout', 'upgrade', 'downgrade', 'renewal', 'cancel', 'resume')),
  amount_sar numeric not null default 0 check (amount_sar >= 0),
  vat_sar numeric not null default 0 check (vat_sar >= 0),
  total_sar numeric not null default 0 check (total_sar >= 0),
  currency text not null default 'SAR' check (currency = 'SAR'),
  status text not null default 'simulated_paid' check (status in ('simulated_paid', 'simulated_void')),
  invoice_no text null unique,
  created_at timestamptz not null default now(),
  meta jsonb not null default '{}'::jsonb,
  constraint billing_events_total check (total_sar = amount_sar + vat_sar)
);
create index if not exists billing_events_subscription_idx on public.billing_events (subscription_id, created_at);

-- Invoices are immutable once written (numbers are never reused or edited).
create or replace function public.billing_events_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'code:immutable' using errcode = 'P0001'; end $$;
drop trigger if exists billing_events_no_update on public.billing_events;
create trigger billing_events_no_update before update on public.billing_events
  for each row execute function public.billing_events_immutable();

alter table public.subscriptions enable row level security;
alter table public.billing_events enable row level security;
revoke all on public.subscriptions, public.billing_events from anon, authenticated;
grant select on public.subscriptions, public.billing_events to authenticated;
grant all on public.subscriptions, public.billing_events to service_role;
grant usage on sequence public.billing_invoice_seq to service_role;
drop policy if exists subscriptions_select on public.subscriptions;
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.org_can(org_id, 'manage_settings') = 'yes'));
drop policy if exists billing_events_select on public.billing_events;
create policy billing_events_select on public.billing_events for select to authenticated
  using (exists (select 1 from public.subscriptions s where s.id = subscription_id
                 and (s.user_id = auth.uid() or (s.org_id is not null and public.org_can(s.org_id, 'manage_settings') = 'yes'))));

-- ---- 3. Entitlement resolution ------------------------------------------------------------------------------------
create or replace function public.live_subscription(_user uuid, _org uuid)
returns public.subscriptions language sql stable security definer set search_path = '' as $$
  select s.* from public.subscriptions s
  where s.status in ('trialing', 'active', 'past_due')
    and (case when _org is not null then s.org_id = _org else s.user_id = _user and s.org_id is null end)
    and not (s.status = 'trialing' and s.trial_ends_at is not null and s.trial_ends_at <= now())
  order by s.created_at desc limit 1
$$;

create or replace function public.effective_plan(_user uuid, _org uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare _s public.subscriptions; _p text;
begin
  _s := public.live_subscription(_user, _org);
  if _s.id is not null then return _s.plan_id; end if;
  if _org is not null then
    -- Never subscribed: a legacy organisation, treated as team active. Lapsed: the free allowance.
    if exists (select 1 from public.subscriptions where org_id = _org) then return 'free'; end if;
    return 'team';
  end if;
  if exists (select 1 from public.personal_workspaces w where w.user_id = _user and w.is_demo) then return 'creator'; end if;
  select plan_id into _p from public.profiles where id = _user;
  return coalesce(_p, 'free');
end $$;

-- Feature check without a caller check (for other SECURITY DEFINER functions and the service role).
-- 'partner_links' answers whether one more active partner link fits the plan.
create or replace function public.plan_feature(_org uuid, _feature text, _user uuid default null)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare _f jsonb; _v jsonb; _n int;
begin
  select features into _f from public.plans where id = public.effective_plan(coalesce(_user, auth.uid()), _org);
  if _f is null or not (_f ? _feature) then return false; end if;
  _v := _f->_feature;
  if _feature = 'partner_links' then
    if jsonb_typeof(_v) = 'null' then return true; end if;
    if _org is null then return false; end if;
    select count(*) into _n from public.partner_links l
     where l.org_id = _org and l.active and (l.expires_at is null or l.expires_at > now());
    return _n < (_v #>> '{}')::int;
  end if;
  return jsonb_typeof(_v) = 'boolean' and _v = 'true'::jsonb or _v = '"limited"'::jsonb;
end $$;

-- Public form: a member asks about their own organisation (or a user about their personal plan).
create or replace function public.plan_allows(_org uuid, _feature text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null and _org is not null
     and not exists (select 1 from public.org_members m where m.org_id = _org and m.user_id = auth.uid() and m.access_status = 'active') then
    return false;
  end if;
  return public.plan_feature(_org, _feature);
end $$;

-- The organisation's own toggles (org_settings.features) now also need the plan for the gated features.
create or replace function public.org_feature(_org uuid, _key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.features->>_key = 'true' from public.org_settings s where s.org_id = _org), false)
     and (case _key when 'api' then public.plan_feature(_org, 'api')
                    when 'analytics' then public.plan_feature(_org, 'analytics')
                    else true end)
$$;

revoke all on function public.live_subscription(uuid, uuid), public.effective_plan(uuid, uuid),
  public.plan_feature(uuid, text, uuid), public.billing_events_immutable() from public, anon, authenticated;
grant execute on function public.live_subscription(uuid, uuid), public.effective_plan(uuid, uuid),
  public.plan_feature(uuid, text, uuid) to service_role;
revoke all on function public.plan_allows(uuid, text) from public, anon;
grant execute on function public.plan_allows(uuid, text) to authenticated, service_role;

-- ---- 4. Trial on organisation creation ----------------------------------------------------------------------------
create or replace function public.organizations_start_trial()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.subscriptions (org_id, plan_id, status, "interval", current_period_start, current_period_end, trial_ends_at)
  values (new.id, 'team', 'trialing', 'month', now(), now() + interval '14 days', now() + interval '14 days');
  return new;
end $$;
revoke all on function public.organizations_start_trial() from public, anon, authenticated;
drop trigger if exists organizations_start_trial on public.organizations;
create trigger organizations_start_trial after insert on public.organizations
  for each row execute function public.organizations_start_trial();

-- Any signed-in user may create an organisation (it starts a 14-day simulated team trial). The old
-- profiles.plan_id → plans.orgs_allowed requirement is dropped; a per-user cap keeps it from being abused.
create or replace function public.create_organization(_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare _id uuid;
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if coalesce(trim(_name), '') = '' then raise exception 'code:name_required' using errcode = 'P0001'; end if;
  if (select count(*) from public.organizations where created_by = auth.uid()) >= 10 then
    raise exception 'code:org_limit' using errcode = 'P0001';
  end if;
  insert into public.organizations (name, created_by) values (trim(_name), auth.uid()) returning id into _id;
  insert into public.org_members (org_id, user_id, role, display_name, email)
  select _id, auth.uid(), 'owner', pr.display_name, u.email from public.profiles pr join auth.users u on u.id = pr.id where pr.id = auth.uid();
  return _id;
end $$;
revoke all on function public.create_organization(text) from public, anon;
grant execute on function public.create_organization(text) to authenticated;

-- ---- 5. Catalogue and simulated billing RPCs ----------------------------------------------------------------------
create or replace function public.plan_catalog()
returns setof public.plans language sql stable security definer set search_path = '' as $$
  select * from public.plans where is_public order by sort
$$;
revoke all on function public.plan_catalog() from public;
grant execute on function public.plan_catalog() to anon, authenticated, service_role;

-- ai_used / ai_limit (the counting rules) are defined with the metering in 20261129120000_v2_ai_metering.sql.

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

-- Shared guard for the billing writers: personal = self; organisation = manage_settings (owner/admin).
create or replace function public.billing_subject_guard(_org uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _org is not null and public.org_can(_org, 'manage_settings') <> 'yes' then
    raise exception 'code:forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function public.billing_record(_sub uuid, _kind text, _amount numeric, _meta jsonb)
returns public.billing_events language plpgsql security definer set search_path = '' as $$
declare e public.billing_events; _vat numeric := round(coalesce(_amount, 0) * 0.15, 2);
begin
  insert into public.billing_events (subscription_id, kind, amount_sar, vat_sar, total_sar, invoice_no, meta)
  values (_sub, _kind, coalesce(_amount, 0), _vat, coalesce(_amount, 0) + _vat,
    case when coalesce(_amount, 0) > 0
      then 'SLM-SIM-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.billing_invoice_seq')::text, 6, '0') end,
    coalesce(_meta, '{}'::jsonb) || jsonb_build_object('simulated', true))
  returning * into e;
  return e;
end $$;
revoke all on function public.billing_subject_guard(uuid), public.billing_record(uuid, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.billing_record(uuid, text, numeric, jsonb) to service_role;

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

create or replace function public.simulate_cancel(_org uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _uid uuid := auth.uid(); cur public.subscriptions; e public.billing_events;
begin
  perform public.billing_subject_guard(_org);
  perform pg_advisory_xact_lock(hashtext('billing'), hashtext(coalesce(_org, _uid)::text));
  cur := public.live_subscription(_uid, _org);
  if cur.id is null then raise exception 'code:no_subscription' using errcode = 'P0001'; end if;
  if cur.cancel_at_period_end then raise exception 'code:already_canceled' using errcode = 'P0001'; end if;
  update public.subscriptions set cancel_at_period_end = true, scheduled_plan_id = null, scheduled_interval = null, updated_at = now()
   where id = cur.id returning * into cur;
  e := public.billing_record(cur.id, 'cancel', 0, jsonb_build_object('effective_at', cur.current_period_end));
  insert into public.audit_events (actor, action, target_table, target_id, meta)
  values (_uid, 'billing.cancel', 'subscriptions', cur.id::text, jsonb_build_object('org_id', _org, 'simulated', true));
  return jsonb_build_object('subscription', to_jsonb(cur), 'event', to_jsonb(e));
end $$;

create or replace function public.simulate_resume(_org uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _uid uuid := auth.uid(); cur public.subscriptions; e public.billing_events;
begin
  perform public.billing_subject_guard(_org);
  perform pg_advisory_xact_lock(hashtext('billing'), hashtext(coalesce(_org, _uid)::text));
  cur := public.live_subscription(_uid, _org);
  if cur.id is null then raise exception 'code:no_subscription' using errcode = 'P0001'; end if;
  if not cur.cancel_at_period_end and cur.scheduled_plan_id is null then raise exception 'code:nothing_to_resume' using errcode = 'P0001'; end if;
  update public.subscriptions set cancel_at_period_end = false, scheduled_plan_id = null, scheduled_interval = null, updated_at = now()
   where id = cur.id returning * into cur;
  e := public.billing_record(cur.id, 'resume', 0, '{}'::jsonb);
  insert into public.audit_events (actor, action, target_table, target_id, meta)
  values (_uid, 'billing.resume', 'subscriptions', cur.id::text, jsonb_build_object('org_id', _org, 'simulated', true));
  return jsonb_build_object('subscription', to_jsonb(cur), 'event', to_jsonb(e));
end $$;

create or replace function public.billing_history(_org uuid default null)
returns setof public.billing_events language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.billing_subject_guard(_org);
  return query select e.* from public.billing_events e join public.subscriptions s on s.id = e.subscription_id
    where (case when _org is null then s.user_id = auth.uid() and s.org_id is null else s.org_id = _org end)
    order by e.created_at desc, e.invoice_no desc nulls last;
end $$;
revoke all on function public.simulate_checkout(text, text, uuid), public.simulate_cancel(uuid), public.simulate_resume(uuid),
  public.billing_history(uuid) from public, anon;
grant execute on function public.simulate_checkout(text, text, uuid), public.simulate_cancel(uuid), public.simulate_resume(uuid),
  public.billing_history(uuid) to authenticated;

-- ---- 6. Daily lifecycle (simulated renewals, trial ends, scheduled downgrades) and the demo reset ----------------
-- Demo sandboxes always start the day on their demo plans: the sandbox org on business, individual demos on creator,
-- so one visitor's simulated cancel or downgrade never breaks the next visitor's demo.
create or replace function public.demo_reset_subscriptions()
returns integer language plpgsql security definer set search_path = '' as $$
declare _n integer := 0; _o uuid; _u uuid;
begin
  delete from public.subscriptions where org_id in (select org_id from public.demo_sandbox_orgs);
  for _o in select org_id from public.demo_sandbox_orgs loop
    insert into public.subscriptions (org_id, plan_id, status, "interval", current_period_start, current_period_end)
    values (_o, 'business', 'active', 'month', now(), now() + interval '1 month');
    _n := _n + 1;
  end loop;
  delete from public.subscriptions where org_id is null and user_id in (select user_id from public.personal_workspaces where is_demo);
  for _u in select user_id from public.personal_workspaces where is_demo and purged_at is null and (expires_at is null or expires_at > now()) loop
    insert into public.subscriptions (user_id, plan_id, status, "interval", current_period_start, current_period_end)
    values (_u, 'creator', 'active', 'month', now(), now() + interval '1 month');
    update public.profiles set plan_id = 'creator' where id = _u;
    _n := _n + 1;
  end loop;
  return _n;
end $$;

create or replace function public.billing_lifecycle()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.subscriptions; np public.plans; _len interval; _renewed int := 0; _ended int := 0; _demo int;
begin
  -- Trials end without a card on file: expired (or canceled if the owner had already canceled).
  update public.subscriptions set status = case when cancel_at_period_end then 'canceled' else 'expired' end, updated_at = now()
   where status = 'trialing' and coalesce(trial_ends_at, current_period_end) <= now();
  get diagnostics _ended = row_count;
  for s in select * from public.subscriptions where status in ('active', 'past_due') and current_period_end <= now() for update loop
    if s.cancel_at_period_end or s.scheduled_plan_id = 'free' then
      update public.subscriptions set status = 'canceled', updated_at = now() where id = s.id;
      if s.user_id is not null then update public.profiles set plan_id = 'free' where id = s.user_id; end if;
      _ended := _ended + 1;
      continue;
    end if;
    select * into np from public.plans where id = coalesce(s.scheduled_plan_id, s.plan_id);
    _len := case coalesce(s.scheduled_interval, s."interval") when 'year' then interval '1 year' else interval '1 month' end;
    update public.subscriptions set plan_id = np.id, "interval" = coalesce(s.scheduled_interval, s."interval"),
      current_period_start = s.current_period_end, current_period_end = s.current_period_end + _len,
      scheduled_plan_id = null, scheduled_interval = null, status = 'active', updated_at = now() where id = s.id;
    if s.user_id is not null then update public.profiles set plan_id = np.id where id = s.user_id; end if;
    perform public.billing_record(s.id, 'renewal',
      case coalesce(s.scheduled_interval, s."interval") when 'year' then np.price_yearly_sar else np.price_monthly_sar end,
      jsonb_build_object('plan', np.id, 'from_plan', s.plan_id, 'period_start', s.current_period_end));
    _renewed := _renewed + 1;
  end loop;
  _demo := public.demo_reset_subscriptions();
  return jsonb_build_object('renewed', _renewed, 'ended', _ended, 'demo_reset', _demo);
end $$;
revoke all on function public.demo_reset_subscriptions(), public.billing_lifecycle() from public, anon, authenticated;
grant execute on function public.demo_reset_subscriptions(), public.billing_lifecycle() to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'saleem-billing';
    perform cron.schedule('saleem-billing', '10 2 * * *', 'select public.billing_lifecycle()');
  end if;
end $$;

-- Existing sandboxes and individual demos get their demo subscriptions now (fresh installs: the demo seed).
select public.demo_reset_subscriptions();

-- ---- 7. Gated features --------------------------------------------------------------------------------------------
-- API keys: plan (business) via org_feature('api'); demo sandbox keys expire within 24 hours (C5).
create or replace function public.create_api_key(_org uuid, _name text, _scopes text[], _days integer default 90)
returns text language plpgsql security definer set search_path = '' as $$
declare _key text := 'slm_' || encode(extensions.gen_random_bytes(24), 'hex'); _id uuid; _expires timestamptz;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if not public.plan_feature(_org, 'api') then raise exception 'code:plan_feature_missing' using errcode = 'P0001'; end if;
  if not public.org_feature(_org, 'api') then raise exception 'code:feature_off' using errcode = 'P0001'; end if;
  if coalesce(_days, 0) not between 1 and 365 then raise exception 'code:invalid_expiry' using errcode = 'P0001'; end if;
  _expires := now() + make_interval(days => _days);
  if exists (select 1 from public.demo_sandbox_orgs d where d.org_id = _org) then _expires := least(_expires, now() + interval '24 hours'); end if;
  insert into public.api_keys (org_id, name, key_prefix, key_hash, scopes, expires_at, created_by)
  values (_org, trim(_name), left(_key, 10), public.api_hash(_key), _scopes, _expires, auth.uid()) returning id into _id;
  insert into public.audit_events (actor, action, target_table, target_id, meta)
  values (auth.uid(), 'api_key.create', 'api_keys', _id::text, jsonb_build_object('org_id', _org, 'scopes', _scopes, 'days', _days, 'expires_at', _expires));
  return _key;
end $$;

create or replace function public.save_webhook_endpoint(_org uuid, _kind text, _url text, _events text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare _id uuid;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _kind = 'webhook' and not public.plan_feature(_org, 'webhooks') then raise exception 'code:plan_feature_missing' using errcode = 'P0001'; end if;
  if (_kind = 'webhook' and not public.org_feature(_org, 'api')) or (_kind in ('slack', 'teams') and not public.org_feature(_org, 'notifications_chat')) then
    raise exception 'code:feature_off' using errcode = 'P0001';
  end if;
  if coalesce(_url, '') !~ '^https://[^\s]+$' then raise exception 'code:invalid_url' using errcode = 'P0001'; end if;
  insert into public.webhook_endpoints (org_id, kind, url, secret, events, created_by)
  values (_org, _kind, _url, encode(extensions.gen_random_bytes(24), 'hex'), _events, auth.uid()) returning id into _id;
  insert into public.audit_events (actor, action, target_table, target_id, meta) values (auth.uid(), 'webhook.create', 'webhook_endpoints', _id::text, jsonb_build_object('org_id', _org, 'kind', _kind, 'events', _events));
  return _id;
end $$;

create or replace function public.create_partner_link(_org uuid, _label text, _products uuid[], _channels text[], _intro text, _terms text)
returns text language plpgsql security definer set search_path = '' as $$
declare _token text := encode(extensions.gen_random_bytes(24), 'hex'); _id uuid;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if not public.org_feature(_org, 'partners') then raise exception 'code:feature_off' using errcode = 'P0001'; end if;
  if not public.plan_feature(_org, 'partner_links') then raise exception 'code:plan_limit' using errcode = 'P0001'; end if;
  if coalesce(trim(_terms), '') = '' then raise exception 'code:terms_required' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(coalesce(_products, '{}')) x where not exists (select 1 from public.products pr where pr.id = x and pr.org_id = _org)) then
    raise exception 'code:invalid_product' using errcode = 'P0001';
  end if;
  insert into public.partner_links (org_id, token_hash, label, allowed_product_ids, allowed_channels, intro_ar, terms_ar, created_by)
  values (_org, public.partner_token_hash(_token), trim(_label), coalesce(_products, '{}'), coalesce(_channels, '{}'), nullif(trim(coalesce(_intro, '')), ''), trim(_terms), auth.uid())
  returning id into _id;
  insert into public.audit_events (actor, action, target_table, target_id, meta)
  values (auth.uid(), 'partner_link.create', 'partner_links', _id::text, jsonb_build_object('org_id', _org, 'label', _label));
  return _token;
end $$;

create or replace function public.create_partner_link_v2(_org uuid, _payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _token text := encode(extensions.gen_random_bytes(24), 'hex'); _id uuid; _products uuid[]; _partners uuid[]; _campaign uuid;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if not public.org_feature(_org, 'partners') then raise exception 'code:feature_off' using errcode = 'P0001'; end if;
  if not public.plan_feature(_org, 'partner_links') then raise exception 'code:plan_limit' using errcode = 'P0001'; end if;
  if coalesce(trim(_payload->>'terms_ar'), '') = '' then raise exception 'code:terms_required' using errcode = 'P0001'; end if;
  if coalesce(trim(_payload->>'label'), '') = '' then raise exception 'code:label_required' using errcode = 'P0001'; end if;
  _products := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(_payload->'product_ids', '[]')) x), '{}');
  _partners := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(_payload->'partner_ids', '[]')) x), '{}');
  _campaign := nullif(_payload->>'campaign_id', '')::uuid;
  if exists (select 1 from unnest(_products) x where not exists (select 1 from public.products pr where pr.id = x and pr.org_id = _org)) then
    raise exception 'code:invalid_product' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(_partners) x where not exists (select 1 from public.org_members m where m.org_id = _org and m.user_id = x and m.role = 'external_uploader')) then
    raise exception 'code:invalid_partner' using errcode = 'P0001';
  end if;
  if _campaign is not null and not exists (select 1 from public.campaigns c where c.id = _campaign and c.org_id = _org) then
    raise exception 'code:invalid_campaign' using errcode = 'P0001';
  end if;
  insert into public.partner_links (org_id, token_hash, label, allowed_product_ids, allowed_channels, allowed_communication_types, intro_ar,
    instructions_ar, terms_ar, created_by, campaign_id, expires_at, max_active_submissions, allowed_partner_ids)
  values (_org, public.partner_token_hash(_token), left(trim(_payload->>'label'), 200), _products,
    coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(_payload->'channels', '[]')) x), '{}'),
    coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(_payload->'communication_types', '[]')) x), '{}'),
    nullif(trim(coalesce(_payload->>'intro_ar', '')), ''), nullif(trim(coalesce(_payload->>'instructions_ar', '')), ''),
    trim(_payload->>'terms_ar'), auth.uid(), _campaign, nullif(_payload->>'expires_at', '')::timestamptz,
    coalesce(nullif(_payload->>'max_active', '')::int, 5), _partners)
  returning id into _id;
  insert into public.audit_events (actor, action, target_table, target_id, meta)
  values (auth.uid(), 'partner_link.create', 'partner_links', _id::text, jsonb_build_object('org_id', _org, 'label', _payload->>'label'));
  return jsonb_build_object('id', _id, 'token', _token);
end $$;
