-- Rollback of 20261129110000_v2_subscriptions.sql (D210). Generated from a catalog diff on the isolated stack (master schema + this
-- migration) and verified: master + all pending migrations + every rollback in reverse = master's schema.
-- Run the rollbacks newest first, each in one transaction. Data written into objects this migration added
-- (new tables, new columns) is dropped with them; take the backup first (RELEASE_PLAN.md §1).
begin;
-- Manual (coordinator): parts a catalog diff cannot see (data, cron, a changed column).
select cron.unschedule(jobid) from cron.job where jobname = 'saleem-billing';
-- Plans added by C4 (the original free/creator/agency rows stay); profiles pointing at them go back to free.
update public.profiles set plan_id = 'free' where plan_id not in ('free', 'creator', 'agency');
delete from public.plans where id not in ('free', 'creator', 'agency');
-- Functions returning the new tables' row types must go before the tables.
drop function if exists public.live_subscription(uuid, uuid);
drop function if exists public.billing_record(uuid, text, numeric, jsonb);
drop function if exists public.billing_history(uuid);
alter table public.plans drop constraint if exists "plans_audience_check";
drop table if exists public.billing_events; -- references subscriptions: dropped first
drop table if exists public.subscriptions;
drop sequence if exists public.billing_invoice_seq;
drop trigger if exists organizations_start_trial on public.organizations;
drop function if exists public.billing_history(uuid);
drop function if exists public.live_subscription(uuid,uuid);
drop function if exists public.plan_allows(uuid,text);
drop function if exists public.billing_events_immutable();
drop function if exists public.effective_plan(uuid,uuid);
drop function if exists public.plan_feature(uuid,text,uuid);
drop function if exists public.organizations_start_trial();
drop function if exists public.plan_catalog();
drop function if exists public.billing_record(uuid,text,numeric,jsonb);
drop function if exists public.my_subscription(uuid);
drop function if exists public.billing_subject_guard(uuid);
drop function if exists public.simulate_checkout(text,text,uuid);
drop function if exists public.simulate_cancel(uuid);
drop function if exists public.simulate_resume(uuid);
drop function if exists public.demo_reset_subscriptions();
drop function if exists public.billing_lifecycle();
CREATE OR REPLACE FUNCTION public.org_feature(_org uuid, _key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select s.features->>_key = 'true' from public.org_settings s where s.org_id = _org), false)
$function$;
CREATE OR REPLACE FUNCTION public.create_organization(_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare _id uuid; _allowed boolean;
begin
  select p.orgs_allowed into _allowed from public.profiles pr join public.plans p on p.id = pr.plan_id where pr.id = auth.uid();
  if not coalesce(_allowed, false) then raise exception 'plan_no_orgs' using errcode = 'P0001'; end if;
  insert into public.organizations (name, created_by) values (trim(_name), auth.uid()) returning id into _id;
  insert into public.org_members (org_id, user_id, role, display_name, email)
  select _id, auth.uid(), 'owner', pr.display_name, u.email from public.profiles pr join auth.users u on u.id = pr.id where pr.id = auth.uid();
  return _id;
end $function$;
CREATE OR REPLACE FUNCTION public.create_api_key(_org uuid, _name text, _scopes text[], _days integer DEFAULT 90)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare _key text := 'slm_' || encode(extensions.gen_random_bytes(24), 'hex'); _id uuid;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if not public.org_feature(_org, 'api') then raise exception 'code:feature_off' using errcode = 'P0001'; end if;
  if coalesce(_days, 0) not between 1 and 365 then raise exception 'code:invalid_expiry' using errcode = 'P0001'; end if;
  insert into public.api_keys (org_id, name, key_prefix, key_hash, scopes, expires_at, created_by)
  values (_org, trim(_name), left(_key, 10), public.api_hash(_key), _scopes, now() + make_interval(days => _days), auth.uid()) returning id into _id;
  insert into public.audit_events (actor, action, target_table, target_id, meta)
  values (auth.uid(), 'api_key.create', 'api_keys', _id::text, jsonb_build_object('org_id', _org, 'scopes', _scopes, 'days', _days));
  return _key;
end $function$;
CREATE OR REPLACE FUNCTION public.save_webhook_endpoint(_org uuid, _kind text, _url text, _events text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare _id uuid;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if (_kind = 'webhook' and not public.org_feature(_org, 'api')) or (_kind in ('slack', 'teams') and not public.org_feature(_org, 'notifications_chat')) then
    raise exception 'code:feature_off' using errcode = 'P0001';
  end if;
  if coalesce(_url, '') !~ '^https://[^\s]+$' then raise exception 'code:invalid_url' using errcode = 'P0001'; end if;
  insert into public.webhook_endpoints (org_id, kind, url, secret, events, created_by)
  values (_org, _kind, _url, encode(extensions.gen_random_bytes(24), 'hex'), _events, auth.uid()) returning id into _id;
  insert into public.audit_events (actor, action, target_table, target_id, meta) values (auth.uid(), 'webhook.create', 'webhook_endpoints', _id::text, jsonb_build_object('org_id', _org, 'kind', _kind, 'events', _events));
  return _id;
end $function$;
CREATE OR REPLACE FUNCTION public.create_partner_link(_org uuid, _label text, _products uuid[], _channels text[], _intro text, _terms text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare _token text := encode(extensions.gen_random_bytes(24), 'hex'); _id uuid;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if not public.org_feature(_org, 'partners') then raise exception 'code:feature_off' using errcode = 'P0001'; end if;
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
end $function$;
CREATE OR REPLACE FUNCTION public.create_partner_link_v2(_org uuid, _payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare _token text := encode(extensions.gen_random_bytes(24), 'hex'); _id uuid; _products uuid[]; _partners uuid[]; _campaign uuid;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if not public.org_feature(_org, 'partners') then raise exception 'code:feature_off' using errcode = 'P0001'; end if;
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
end $function$;
alter table public.plans drop column if exists "contact_sales";
alter table public.plans drop column if exists "audience";
alter table public.plans drop column if exists "features";
alter table public.plans drop column if exists "tagline_en";
alter table public.plans drop column if exists "price_monthly_sar";
alter table public.plans drop column if exists "seats";
alter table public.plans drop column if exists "tagline_ar";
alter table public.plans drop column if exists "price_yearly_sar";
alter table public.plans drop column if exists "limits";
alter table public.plans drop column if exists "is_public";
commit;
