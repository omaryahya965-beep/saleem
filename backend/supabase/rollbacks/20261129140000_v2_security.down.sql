-- Rollback of 20261129140000_v2_security.sql (D210). Generated from a catalog diff on the isolated stack (master schema + this
-- migration) and verified: master + all pending migrations + every rollback in reverse = master's schema.
-- Run the rollbacks newest first, each in one transaction. Data written into objects this migration added
-- (new tables, new columns) is dropped with them; take the backup first (RELEASE_PLAN.md §1).
begin;
-- Manual (coordinator): parts a catalog diff cannot see (data, cron, a changed column).
select cron.unschedule(jobid) from cron.job where jobname = 'saleem-demo-purge';
grant delete on public.submissions to authenticated; -- the migration revoked the client DELETE (C5)
drop table if exists public.demo_auth_unlocks;
drop trigger if exists submissions_media_paths on public.submissions;
create policy "own delete submissions" on public.submissions as permissive for delete to authenticated using (((user_id = auth.uid()) AND (NOT is_demo)));
drop function if exists public.erase_promotions(uuid[]);
drop function if exists public.submissions_media_paths();
drop function if exists public.demo_persona_emails();
drop function if exists public.is_demo_persona(uuid);
drop function if exists public.demo_user_id(text);
drop function if exists public.delete_draft_version(uuid);
drop function if exists public.demo_unlock_auth(uuid,integer);
drop function if exists public.demo_sandbox_purge();
drop function if exists public.webhook_url_allowed(text);
drop function if exists public.webhook_claim(integer);
drop function if exists public.delete_account_data(uuid);
drop trigger if exists protect_demo_auth on auth.users; -- auth schema: not in the public catalog diff
drop function if exists public.protect_demo_auth();
revoke all on function public.handle_new_user() from public, anon, authenticated, service_role;
grant execute on function public.handle_new_user() to public;
grant execute on function public.handle_new_user() to anon;
grant execute on function public.handle_new_user() to authenticated;
grant execute on function public.handle_new_user() to service_role;
revoke all on function public.owns_submission(uuid) from public, anon, authenticated, service_role;
grant execute on function public.owns_submission(uuid) to public;
grant execute on function public.owns_submission(uuid) to anon;
grant execute on function public.owns_submission(uuid) to authenticated;
grant execute on function public.owns_submission(uuid) to service_role;
CREATE OR REPLACE FUNCTION public.set_org_member_role(_org uuid, _user uuid, _role public.org_role)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  if _role = 'owner' and public.org_role_of(_org) <> 'owner' then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.org_role_of(_org, _user) = 'owner' and (select count(*) from public.org_members where org_id = _org and role = 'owner') = 1 and _role <> 'owner' then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  update public.org_members set role = _role where org_id = _org and user_id = _user;
end $function$;
revoke all on function public.audit_trigger() from public, anon, authenticated, service_role;
grant execute on function public.audit_trigger() to public;
grant execute on function public.audit_trigger() to anon;
grant execute on function public.audit_trigger() to authenticated;
grant execute on function public.audit_trigger() to service_role;
revoke all on function public.submissions_v2_set_current() from public, anon, authenticated, service_role;
grant execute on function public.submissions_v2_set_current() to public;
grant execute on function public.submissions_v2_set_current() to anon;
grant execute on function public.submissions_v2_set_current() to authenticated;
grant execute on function public.submissions_v2_set_current() to service_role;
revoke all on function public.promotions_touch() from public, anon, authenticated, service_role;
grant execute on function public.promotions_touch() to public;
grant execute on function public.promotions_touch() to anon;
grant execute on function public.promotions_touch() to authenticated;
grant execute on function public.promotions_touch() to service_role;
revoke all on function public.products_guard() from public, anon, authenticated, service_role;
grant execute on function public.products_guard() to public;
grant execute on function public.products_guard() to anon;
grant execute on function public.products_guard() to authenticated;
grant execute on function public.products_guard() to service_role;
revoke all on function public.promotions_product_matches() from public, anon, authenticated, service_role;
grant execute on function public.promotions_product_matches() to public;
grant execute on function public.promotions_product_matches() to anon;
grant execute on function public.promotions_product_matches() to authenticated;
grant execute on function public.promotions_product_matches() to service_role;
revoke all on function public.org_settings_touch() from public, anon, authenticated, service_role;
grant execute on function public.org_settings_touch() to public;
grant execute on function public.org_settings_touch() to anon;
grant execute on function public.org_settings_touch() to authenticated;
grant execute on function public.org_settings_touch() to service_role;
revoke all on function public.organizations_default_settings() from public, anon, authenticated, service_role;
grant execute on function public.organizations_default_settings() to public;
grant execute on function public.organizations_default_settings() to anon;
grant execute on function public.organizations_default_settings() to authenticated;
grant execute on function public.organizations_default_settings() to service_role;
CREATE OR REPLACE FUNCTION public.forbid_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  raise exception 'code:immutable_record' using errcode = 'P0001';
end $function$;
revoke all on function public.forbid_mutation() from public, anon, authenticated, service_role;
grant execute on function public.forbid_mutation() to public;
grant execute on function public.forbid_mutation() to anon;
grant execute on function public.forbid_mutation() to authenticated;
grant execute on function public.forbid_mutation() to service_role;
revoke all on function public.submissions_v2_version_event() from public, anon, authenticated, service_role;
grant execute on function public.submissions_v2_version_event() to public;
grant execute on function public.submissions_v2_version_event() to anon;
grant execute on function public.submissions_v2_version_event() to authenticated;
grant execute on function public.submissions_v2_version_event() to service_role;
revoke all on function public.normalize_ar_sql(text) from public, anon, authenticated, service_role;
grant execute on function public.normalize_ar_sql(text) to public;
grant execute on function public.normalize_ar_sql(text) to anon;
grant execute on function public.normalize_ar_sql(text) to authenticated;
grant execute on function public.normalize_ar_sql(text) to service_role;
revoke all on function public.comments_carry_change_requests() from public, anon, authenticated, service_role;
grant execute on function public.comments_carry_change_requests() to public;
grant execute on function public.comments_carry_change_requests() to anon;
grant execute on function public.comments_carry_change_requests() to authenticated;
grant execute on function public.comments_carry_change_requests() to service_role;
revoke all on function public.comments_decision_note() from public, anon, authenticated, service_role;
grant execute on function public.comments_decision_note() to public;
grant execute on function public.comments_decision_note() to anon;
grant execute on function public.comments_decision_note() to authenticated;
grant execute on function public.comments_decision_note() to service_role;
revoke all on function public.libraries_normalize() from public, anon, authenticated, service_role;
grant execute on function public.libraries_normalize() to public;
grant execute on function public.libraries_normalize() to anon;
grant execute on function public.libraries_normalize() to authenticated;
grant execute on function public.libraries_normalize() to service_role;
revoke all on function public.internal_rules_versioning() from public, anon, authenticated, service_role;
grant execute on function public.internal_rules_versioning() to public;
grant execute on function public.internal_rules_versioning() to anon;
grant execute on function public.internal_rules_versioning() to authenticated;
grant execute on function public.internal_rules_versioning() to service_role;
CREATE OR REPLACE FUNCTION public.decide_risk(_pid uuid, _accept boolean, _reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.promotions; d public.review_decisions; _to public.promotion_review_status;
begin
  select * into p from public.promotions where id = _pid for update;
  if p.id is null then raise exception 'code:not_found' using errcode = 'P0001'; end if;
  if p.review_status <> 'reviewing_risk' then raise exception 'code:invalid_status' using errcode = 'P0001'; end if;
  if p.risk_acceptor_id is distinct from auth.uid()
     or not exists (select 1 from public.org_members m where m.org_id = p.org_id and m.user_id = auth.uid() and m.can_accept_risk) then
    raise exception 'code:forbidden' using errcode = '42501';
  end if;
  if public.promotion_uploader(_pid) = auth.uid() then raise exception 'code:separation_of_duties' using errcode = '42501'; end if;
  if coalesce(trim(_reason), '') = '' then raise exception 'code:reason_required' using errcode = 'P0001'; end if;
  _to := case when _accept then 'risk_accepted'::public.promotion_review_status else coalesce(p.risk_from_status, 'rejected') end;
  d := public.write_decision(p, case when _accept then 'risk_accept' else 'risk_decline' end, 'risk_acceptor', _to, '{}', null, null, _reason);
  update public.promotions set review_status = _to, risk_from_status = case when _accept then risk_from_status else null end, updated_at = now() where id = _pid;
  perform public.log_review_event(_pid, p.current_version_id, case when _accept then 'risk_accepted' else 'risk_declined' end, 'reviewing_risk', _to::text,
    jsonb_build_object('decision_id', d.id));
  perform public.notify_user(public.promotion_uploader(_pid), 'risk_decided', p.current_version_id,
    jsonb_build_object('promotion_id', _pid, 'title', p.title, 'accepted', _accept));
  return d.id;
end $function$;
revoke all on function public.partner_create_promotion(text,text,uuid,text[],public.communication_type) from public, anon, authenticated, service_role;
grant execute on function public.partner_create_promotion(text,text,uuid,text[],public.communication_type) to anon;
grant execute on function public.partner_create_promotion(text,text,uuid,text[],public.communication_type) to authenticated;
grant execute on function public.partner_create_promotion(text,text,uuid,text[],public.communication_type) to service_role;
revoke all on function public.decide_partner_access(uuid,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.decide_partner_access(uuid,uuid,boolean) to anon;
grant execute on function public.decide_partner_access(uuid,uuid,boolean) to authenticated;
grant execute on function public.decide_partner_access(uuid,uuid,boolean) to service_role;
revoke all on function public.promotions_evergreen_guard() from public, anon, authenticated, service_role;
grant execute on function public.promotions_evergreen_guard() to public;
grant execute on function public.promotions_evergreen_guard() to anon;
grant execute on function public.promotions_evergreen_guard() to authenticated;
grant execute on function public.promotions_evergreen_guard() to service_role;
revoke all on function public.saudi_business_day_after(timestamp with time zone,date[]) from public, anon, authenticated, service_role;
grant execute on function public.saudi_business_day_after(timestamp with time zone,date[]) to anon;
grant execute on function public.saudi_business_day_after(timestamp with time zone,date[]) to authenticated;
grant execute on function public.saudi_business_day_after(timestamp with time zone,date[]) to service_role;
revoke all on function public.business_days_between(timestamp with time zone,timestamp with time zone,integer[]) from public, anon, authenticated, service_role;
grant execute on function public.business_days_between(timestamp with time zone,timestamp with time zone,integer[]) to public;
grant execute on function public.business_days_between(timestamp with time zone,timestamp with time zone,integer[]) to anon;
grant execute on function public.business_days_between(timestamp with time zone,timestamp with time zone,integer[]) to authenticated;
grant execute on function public.business_days_between(timestamp with time zone,timestamp with time zone,integer[]) to service_role;
revoke all on function public.review_events_webhooks() from public, anon, authenticated, service_role;
grant execute on function public.review_events_webhooks() to public;
grant execute on function public.review_events_webhooks() to anon;
grant execute on function public.review_events_webhooks() to authenticated;
grant execute on function public.review_events_webhooks() to service_role;
CREATE OR REPLACE FUNCTION public.save_webhook_endpoint(_org uuid, _kind text, _url text, _events text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
revoke all on function public.partner_open_states() from public, anon, authenticated, service_role;
grant execute on function public.partner_open_states() to public;
grant execute on function public.partner_open_states() to anon;
grant execute on function public.partner_open_states() to authenticated;
grant execute on function public.partner_open_states() to service_role;
revoke all on function public.self_approval_default_blocked_packs() from public, anon, authenticated, service_role;
grant execute on function public.self_approval_default_blocked_packs() to public;
grant execute on function public.self_approval_default_blocked_packs() to anon;
grant execute on function public.self_approval_default_blocked_packs() to authenticated;
grant execute on function public.self_approval_default_blocked_packs() to service_role;
revoke all on function public.can_use_studio(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_use_studio(uuid) to public;
grant execute on function public.can_use_studio(uuid) to anon;
grant execute on function public.can_use_studio(uuid) to authenticated;
grant execute on function public.can_use_studio(uuid) to service_role;
CREATE OR REPLACE FUNCTION public.approval_blockers(_pid uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.promotions; _settings public.org_settings; _run uuid; _out text[] := '{}'; _n int; _status text;
begin
  select * into p from public.promotions where id = _pid;
  if p.id is null then return array['not_found']; end if;
  select status::text into _status from public.submissions where id = p.current_version_id;
  if _status is distinct from 'done' then _out := array_append(_out, ('analysis_not_done:' || coalesce(_status, 'none'))::text); end if;
  _run := public.latest_run_id(p.current_version_id);
  select * into _settings from public.org_settings where org_id = p.org_id;
  -- Confirmed violations the reviewer asked to correct (or asked evidence for) and nobody verified.
  select count(*) into _n from public.findings f
  where f.run_id = _run and f.severity = 'violation' and f.status in ('actioned', 'evidence_required', 'clarification_required')
    and exists (select 1 from public.finding_responses r where r.finding_id = f.id and r.actor_role = 'reviewer');
  if _n > 0 then _out := array_append(_out, ('confirmed_violations:' || _n)::text); end if;
  if coalesce(_settings.require_reviewer_responses, true) then
    select count(*) into _n from public.findings f
    where f.run_id = _run and f.status not in ('resolved', 'verified')
      and not exists (select 1 from public.finding_responses r where r.finding_id = f.id and r.actor_role = 'reviewer');
    if _n > 0 then _out := array_append(_out, ('missing_reviewer_responses:' || _n)::text); end if;
  end if;
  return _out;
end $function$;
CREATE OR REPLACE FUNCTION public.remove_org_member(_org uuid, _user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if _user <> auth.uid() and not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  if public.org_role_of(_org, _user) = 'owner' and (select count(*) from public.org_members where org_id = _org and role = 'owner') = 1 then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  delete from public.org_members where org_id = _org and user_id = _user;
end $function$;
revoke all on function public.is_org_member(uuid,public.org_role[]) from public, anon, authenticated, service_role;
grant execute on function public.is_org_member(uuid,public.org_role[]) to public;
grant execute on function public.is_org_member(uuid,public.org_role[]) to anon;
grant execute on function public.is_org_member(uuid,public.org_role[]) to authenticated;
grant execute on function public.is_org_member(uuid,public.org_role[]) to service_role;
CREATE OR REPLACE FUNCTION public.org_role_of(_org uuid, _uid uuid DEFAULT auth.uid())
 RETURNS public.org_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select role from public.org_members where org_id = _org and user_id = _uid
$function$;
revoke all on function public.org_role_of(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.org_role_of(uuid,uuid) to public;
grant execute on function public.org_role_of(uuid,uuid) to anon;
grant execute on function public.org_role_of(uuid,uuid) to authenticated;
grant execute on function public.org_role_of(uuid,uuid) to service_role;
revoke all on function public.create_partner_link(uuid,text,uuid[],text[],text,text) from public, anon, authenticated, service_role;
grant execute on function public.create_partner_link(uuid,text,uuid[],text[],text,text) to anon;
grant execute on function public.create_partner_link(uuid,text,uuid[],text[],text,text) to authenticated;
grant execute on function public.create_partner_link(uuid,text,uuid[],text[],text,text) to service_role;
revoke all on function public.set_partner_link_active(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_partner_link_active(uuid,boolean) to anon;
grant execute on function public.set_partner_link_active(uuid,boolean) to authenticated;
grant execute on function public.set_partner_link_active(uuid,boolean) to service_role;
revoke all on function public.partner_join(text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.partner_join(text,boolean) to anon;
grant execute on function public.partner_join(text,boolean) to authenticated;
grant execute on function public.partner_join(text,boolean) to service_role;
revoke all on function public.guess_rule_category(text,text) from public, anon, authenticated, service_role;
grant execute on function public.guess_rule_category(text,text) to public;
grant execute on function public.guess_rule_category(text,text) to anon;
grant execute on function public.guess_rule_category(text,text) to authenticated;
grant execute on function public.guess_rule_category(text,text) to service_role;
revoke all on function public.ar_token(text) from public, anon, authenticated, service_role;
grant execute on function public.ar_token(text) to public;
grant execute on function public.ar_token(text) to anon;
grant execute on function public.ar_token(text) to authenticated;
grant execute on function public.ar_token(text) to service_role;
revoke all on function public.text_overlap(text,text) from public, anon, authenticated, service_role;
grant execute on function public.text_overlap(text,text) to public;
grant execute on function public.text_overlap(text,text) to anon;
grant execute on function public.text_overlap(text,text) to authenticated;
grant execute on function public.text_overlap(text,text) to service_role;
revoke all on function public.submissions_webhooks() from public, anon, authenticated, service_role;
grant execute on function public.submissions_webhooks() to public;
grant execute on function public.submissions_webhooks() to anon;
grant execute on function public.submissions_webhooks() to authenticated;
grant execute on function public.submissions_webhooks() to service_role;
CREATE OR REPLACE FUNCTION public.submissions_force_initial_state()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare _plan public.plans; _used int; _batch_count int;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  new.status := 'queued'; new.progress := 0; new.current_step := 'transcribe'; new.overall_status := null;
  new.analyzed_at := null; new.error_message := null; new.media_deleted_at := null; new.attempts := 0;
  new.is_demo := false; new.user_id := auth.uid();

  select p.* into _plan from public.profiles pr join public.plans p on p.id = pr.plan_id where pr.id = auth.uid();
  select count(*) into _used from public.submissions where user_id = auth.uid() and created_at >= date_trunc('month', now());
  if _plan.id is not null and _used >= _plan.monthly_checks then
    raise exception 'quota_exceeded' using errcode = 'P0001', hint = format('%s/%s', _used, _plan.monthly_checks);
  end if;
  if _plan.id is not null and coalesce(new.duration_seconds, 0) > _plan.max_clip_seconds + 0.5 then
    raise exception 'clip_too_long' using errcode = 'P0001';
  end if;
  if new.batch_id is not null then
    if not exists (select 1 from public.batches where id = new.batch_id and user_id = auth.uid()) then raise exception 'forbidden' using errcode = '42501'; end if;
    select count(*) into _batch_count from public.submissions where batch_id = new.batch_id;
    if _batch_count >= coalesce(_plan.max_batch, 20) then raise exception 'batch_full' using errcode = 'P0001'; end if;
  end if;
  if new.org_id is not null and not public.is_org_member(new.org_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  if new.campaign_id is not null and not exists (select 1 from public.campaigns c where c.id = new.campaign_id and c.org_id = new.org_id) then
    raise exception 'campaign_mismatch' using errcode = 'P0001';
  end if;
  return new;
end $function$;
revoke all on function public.submissions_force_initial_state() from public, anon, authenticated, service_role;
grant execute on function public.submissions_force_initial_state() to public;
grant execute on function public.submissions_force_initial_state() to anon;
grant execute on function public.submissions_force_initial_state() to authenticated;
grant execute on function public.submissions_force_initial_state() to service_role;
revoke all on function public.internal_rules_snapshot() from public, anon, authenticated, service_role;
grant execute on function public.internal_rules_snapshot() to public;
grant execute on function public.internal_rules_snapshot() to anon;
grant execute on function public.internal_rules_snapshot() to authenticated;
grant execute on function public.internal_rules_snapshot() to service_role;
revoke all on function public.studio_touch() from public, anon, authenticated, service_role;
grant execute on function public.studio_touch() to public;
grant execute on function public.studio_touch() to anon;
grant execute on function public.studio_touch() to authenticated;
grant execute on function public.studio_touch() to service_role;
CREATE OR REPLACE FUNCTION public.submissions_v2_attach_promotion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  _pid uuid := new.promotion_id;
  _explicit boolean := new.promotion_id is not null;
  _p public.promotions;
  _next int;
  _prev uuid;
  _client boolean := coalesce(auth.role(), '') = 'authenticated';
begin
  if _pid is null and new.parent_id is not null then
    select s.promotion_id into _pid from public.submissions s
    where s.id = new.parent_id and s.user_id is not distinct from new.user_id and s.is_demo = new.is_demo;
  end if;

  if _pid is not null then
    select * into _p from public.promotions where id = _pid for update;   -- serialises version numbers
    if _p.id is null then raise exception 'code:promotion_not_found' using errcode = 'P0001'; end if;
    if _client and not (
      _p.owner_id = auth.uid()
      or (_p.org_id is not null and public.is_org_member(_p.org_id, array['owner', 'admin', 'creator']::public.org_role[]))
    ) then
      if _explicit then raise exception 'code:promotion_forbidden' using errcode = '42501'; end if;
      _pid := null;   -- legacy re-check of something the caller cannot extend: start a new promotion
    elsif not public.promotion_is_open(_p.review_status) then
      raise exception 'code:promotion_locked' using errcode = 'P0001';
    end if;
  end if;

  if _pid is null then
    insert into public.promotions (owner_id, org_id, campaign_id, title, channels, is_paid, caption, is_demo)
    values (new.user_id, new.org_id, new.campaign_id,
            left(coalesce(nullif(trim(new.title), ''), 'إعلان جديد'), 200),
            array[new.platform::text], new.is_paid_ad, nullif(new.caption, ''), coalesce(new.is_demo, false))
    returning * into _p;
    _pid := _p.id;
  else
    -- A version always belongs to its promotion's workspace (org reviewers must be able to read it).
    new.org_id := _p.org_id;
    new.campaign_id := coalesce(new.campaign_id, _p.campaign_id);
  end if;

  select coalesce(max(version_no), 0) + 1 into _next from public.submissions where promotion_id = _pid;
  if new.parent_id is null and _next > 1 then
    select id into _prev from public.submissions where promotion_id = _pid and version_no = _next - 1;
    new.parent_id := _prev;   -- keeps the existing re-check comparison («ما أُصلح وما بقي») working
  end if;
  new.promotion_id := _pid;
  new.version_no := _next;
  return new;
end $function$;
revoke all on function public.submissions_v2_attach_promotion() from public, anon, authenticated, service_role;
grant execute on function public.submissions_v2_attach_promotion() to public;
grant execute on function public.submissions_v2_attach_promotion() to anon;
grant execute on function public.submissions_v2_attach_promotion() to authenticated;
grant execute on function public.submissions_v2_attach_promotion() to service_role;
alter table public.finding_responses add constraint "finding_responses_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE CASCADE not valid;
alter table public.demo_sandbox_orgs drop column if exists "seeded_at";
commit;
