-- Transformation C5 (D229–): targeted security fixes with no extra friction for the demo.
--   1. media paths of a version must start with <auth.uid()>/<version id>/ (insert and update, client writes)
--   2. version insert quota uses the C4 entitlement (no longer profiles.plan_id × every submission)
--   3. create-ad side door: auto-creating an org promotion needs create_promotion
--   4. direct DELETE on submissions revoked; drafts go through delete_draft_version
--   5. risk acceptor cleared on role change; decide_risk re-checks role and feature
--   6. co-owners: non-owners cannot demote or remove an owner; demo personas keep their sandbox role
--   7. demo personas: email/password/deletion refused on auth.users (service unlock for the seed)
--   8. sandbox visitor content purged after 24 h (seeded rows kept: created before demo_sandbox_orgs.seeded_at)
--   9. webhooks: private/loopback/link-local/metadata destinations refused; deliveries claimed atomically
--  10. transactional account deletion (immutable review rows keep the actor id as a tombstone)
--  11. oracle RPCs answer only for members; helper functions revoked from anon
-- Rollback: rollbacks/20261129140000_v2_security.down.sql.

-- ---- Demo persona helpers --------------------------------------------------------------------------------------
create or replace function public.demo_persona_emails()
returns text[] language sql immutable set search_path = '' as $$
  select array['owner@demo.saleem.app', 'orgadmin@demo.saleem.app', 'lead@demo.saleem.app', 'reviewer@demo.saleem.app',
               'legal@demo.saleem.app', 'marketer@demo.saleem.app', 'partner@demo.saleem.app', 'extreviewer@demo.saleem.app',
               'viewer@demo.saleem.app', 'individual@demo.saleem.app']
$$;
create or replace function public.is_demo_persona(_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = _user and lower(u.email) = any(public.demo_persona_emails()))
$$;
-- demo-login looks personas up by email (listUsers broke past 1,000 users).
create or replace function public.demo_user_id(_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(_email)) limit 1
$$;
revoke all on function public.demo_persona_emails(), public.is_demo_persona(uuid), public.demo_user_id(text) from public, anon, authenticated;
grant execute on function public.demo_persona_emails(), public.is_demo_persona(uuid), public.demo_user_id(text) to service_role;

-- ---- 1. Media paths ----------------------------------------------------------------------------------------------
-- The service role (analyze, cleanup-media, demo seed) is trusted and unchanged; analyze also checks the prefix
-- before any download (AI stream).
create or replace function public.submissions_media_paths()
returns trigger language plpgsql set search_path = '' as $$
declare _prefix text;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  _prefix := auth.uid()::text || '/' || new.id::text || '/';
  if (new.file_path is not null and (tg_op = 'INSERT' or new.file_path is distinct from old.file_path) and left(new.file_path, length(_prefix)) <> _prefix)
     or (new.audio_path is not null and (tg_op = 'INSERT' or new.audio_path is distinct from old.audio_path) and left(new.audio_path, length(_prefix)) <> _prefix)
     or (new.thumbnail_path is not null and (tg_op = 'INSERT' or new.thumbnail_path is distinct from old.thumbnail_path) and left(new.thumbnail_path, length(_prefix)) <> _prefix)
     or (tg_op = 'UPDATE' and new.id is distinct from old.id) then
    raise exception 'code:invalid_media_path' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists submissions_media_paths on public.submissions;
create trigger submissions_media_paths before insert or update of file_path, audio_path, thumbnail_path, id on public.submissions
  for each row execute function public.submissions_media_paths();

-- ---- 2. Version insert quota (C4 entitlement, same counting as ai_reserve) -------------------------------------
create or replace function public.submissions_force_initial_state()
returns trigger language plpgsql security definer set search_path = public as $$
declare _plan public.plans; _org uuid; _limit int; _used numeric; _batch_count int;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  new.status := 'queued'; new.progress := 0; new.current_step := 'transcribe'; new.overall_status := null;
  new.analyzed_at := null; new.error_message := null; new.media_deleted_at := null; new.attempts := 0;
  new.is_demo := false; new.user_id := auth.uid();

  _org := coalesce(new.org_id, (select p.org_id from public.promotions p where p.id = new.promotion_id));
  select * into _plan from public.plans where id = public.effective_plan(auth.uid(), _org);
  _limit := public.ai_limit('analysis', auth.uid(), _org);
  _used := public.ai_used('analysis', auth.uid(), _org);
  if _limit is not null and _used >= _limit then
    raise exception 'quota_exceeded' using errcode = 'P0001', hint = format('%s/%s', _used, _limit);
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
end $$;

-- ---- 3. Create-ad side door (audit M1) -------------------------------------------------------------------------
create or replace function public.submissions_v2_attach_promotion()
returns trigger language plpgsql security definer set search_path = '' as $$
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
    -- C5: a new org advertisement needs the create_promotion permission (owner, admin, creator). Partners create
    -- theirs through partner_create_promotion (explicit promotion), never through this path.
    if _client and new.org_id is not null and coalesce(public.org_can(new.org_id, 'create_promotion'), 'no') <> 'yes' then
      raise exception 'code:forbidden' using errcode = '42501';
    end if;
    insert into public.promotions (owner_id, org_id, campaign_id, title, channels, is_paid, caption, is_demo)
    values (new.user_id, new.org_id, new.campaign_id,
            left(coalesce(nullif(trim(new.title), ''), 'إعلان جديد'), 200),
            array[new.platform::text], new.is_paid_ad, nullif(new.caption, ''), coalesce(new.is_demo, false))
    returning * into _p;
    _pid := _p.id;
  else
    new.org_id := _p.org_id;
    new.campaign_id := coalesce(new.campaign_id, _p.campaign_id);
  end if;

  select coalesce(max(version_no), 0) + 1 into _next from public.submissions where promotion_id = _pid;
  if new.parent_id is null and _next > 1 then
    select id into _prev from public.submissions where promotion_id = _pid and version_no = _next - 1;
    new.parent_id := _prev;
  end if;
  new.promotion_id := _pid;
  new.version_no := _next;
  return new;
end $$;

-- ---- Immutable records: erasure bypass for SECURITY DEFINER erasure functions only -----------------------------
-- review_decisions / review_events / finding_responses stay immutable for everyone. The account-deletion and
-- sandbox-purge functions below set saleem.erasure for their transaction; clients cannot reach that (PostgREST does
-- not expose set_config, and the check also requires the function owner as current_user).
create or replace function public.forbid_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_setting('saleem.erasure', true) = 'on' and current_user in ('postgres', 'supabase_admin') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  raise exception 'code:immutable_record' using errcode = 'P0001';
end $$;
-- finding_responses.actor_id cascaded from auth.users into an immutable table (audit D1): the actor id stays as a
-- tombstone (as on review_decisions / review_events, which never had a foreign key to auth.users).
alter table public.finding_responses drop constraint if exists finding_responses_actor_id_fkey;

-- Deletes promotions with their versions and their review trail (internal; erasure functions only).
create or replace function public.erase_promotions(_ids uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare _n integer;
begin
  if coalesce(cardinality(_ids), 0) = 0 then return 0; end if;
  perform set_config('saleem.erasure', 'on', true);
  delete from public.approval_conditions where promotion_id = any(_ids);
  delete from public.finding_responses where submission_id in (select id from public.submissions where promotion_id = any(_ids));
  delete from public.review_decisions where promotion_id = any(_ids);
  delete from public.review_events where promotion_id = any(_ids);
  update public.promotions set current_version_id = null where id = any(_ids);
  delete from public.submissions where promotion_id = any(_ids);
  delete from public.promotions where id = any(_ids);
  get diagnostics _n = row_count;
  return _n;
end $$;
revoke all on function public.erase_promotions(uuid[]) from public, anon, authenticated;

-- ---- 4. Version delete (audit M2) --------------------------------------------------------------------------------
drop policy if exists "own delete submissions" on public.submissions;
revoke delete on public.submissions from anon, authenticated;
-- The uploader may delete their own version while its promotion is still a draft and nobody decided on it.
create or replace function public.delete_draft_version(_sid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.submissions; _status text;
begin
  select * into s from public.submissions where id = _sid for update;
  if s.id is null or s.user_id is distinct from auth.uid() or s.is_demo then raise exception 'code:not_found' using errcode = 'P0001'; end if;
  select review_status::text into _status from public.promotions where id = s.promotion_id;
  if s.promotion_id is not null and _status is distinct from 'draft' then raise exception 'code:not_a_draft' using errcode = 'P0001'; end if;
  if exists (select 1 from public.review_decisions d where d.submission_id = _sid) then raise exception 'code:has_decisions' using errcode = 'P0001'; end if;
  perform set_config('saleem.erasure', 'on', true);
  delete from public.finding_responses where submission_id = _sid;
  delete from public.review_events where submission_id = _sid;
  update public.promotions set current_version_id = (
      select x.id from public.submissions x where x.promotion_id = s.promotion_id and x.id <> _sid order by x.version_no desc limit 1)
   where id = s.promotion_id and current_version_id = _sid;
  delete from public.submissions where id = _sid;
end $$;
revoke all on function public.delete_draft_version(uuid) from public, anon;
grant execute on function public.delete_draft_version(uuid) to authenticated;

-- ---- 5 + 6. Roles: risk acceptor, co-owners, demo personas -----------------------------------------------------
create or replace function public.set_org_member_role(_org uuid, _user uuid, _role public.org_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  if _role = 'owner' and public.org_role_of(_org) <> 'owner' then raise exception 'forbidden' using errcode = '42501'; end if;
  -- Co-owners: only an owner can change another owner's role.
  if public.org_role_of(_org, _user) = 'owner' and public.org_role_of(_org) <> 'owner' then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.demo_sandbox_orgs d where d.org_id = _org) and public.is_demo_persona(_user) then
    raise exception 'code:demo_protected' using errcode = '42501';
  end if;
  if public.org_role_of(_org, _user) = 'owner' and (select count(*) from public.org_members where org_id = _org and role = 'owner') = 1 and _role <> 'owner' then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  -- A role change always clears the risk-acceptor flag; an owner/admin sets it again for the new role (M3).
  update public.org_members set role = _role,
    can_accept_risk = case when role is distinct from _role then false else can_accept_risk end
  where org_id = _org and user_id = _user;
end $$;

create or replace function public.remove_org_member(_org uuid, _user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _user <> auth.uid() and not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  if _user <> auth.uid() and public.org_role_of(_org, _user) = 'owner' and public.org_role_of(_org) <> 'owner' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.demo_sandbox_orgs d where d.org_id = _org) and public.is_demo_persona(_user) then
    raise exception 'code:demo_protected' using errcode = '42501';
  end if;
  if public.org_role_of(_org, _user) = 'owner' and (select count(*) from public.org_members where org_id = _org and role = 'owner') = 1 then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  delete from public.org_members where org_id = _org and user_id = _user;
end $$;

create or replace function public.decide_risk(_pid uuid, _accept boolean, _reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare p public.promotions; d public.review_decisions; _to public.promotion_review_status;
begin
  select * into p from public.promotions where id = _pid for update;
  if p.id is null then raise exception 'code:not_found' using errcode = 'P0001'; end if;
  if p.review_status <> 'reviewing_risk' then raise exception 'code:invalid_status' using errcode = 'P0001'; end if;
  if p.risk_acceptor_id is distinct from auth.uid()
     or not exists (select 1 from public.org_members m where m.org_id = p.org_id and m.user_id = auth.uid() and m.can_accept_risk
                    and m.access_status = 'active' and public.org_role_can(m.role, 'accept_risk') <> 'no') then
    raise exception 'code:forbidden' using errcode = '42501';
  end if;
  if not public.org_feature(p.org_id, 'risk_acceptance') then raise exception 'code:feature_off' using errcode = 'P0001'; end if;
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
end $$;

-- Existing flags held by roles that cannot accept risk are cleared now.
update public.org_members set can_accept_risk = false where can_accept_risk and public.org_role_can(role, 'accept_risk') = 'no';

-- ---- 7. Demo personas on auth.users ------------------------------------------------------------------------------
-- Email, password and phone changes of any @demo.saleem.app account, and deletion of the fixed personas, are
-- refused. The demo seed (service role) unlocks a persona for a short window before it resets the password.
create table if not exists public.demo_auth_unlocks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  until timestamptz not null
);
alter table public.demo_auth_unlocks enable row level security;
revoke all on public.demo_auth_unlocks from anon, authenticated;
grant all on public.demo_auth_unlocks to service_role;

create or replace function public.demo_unlock_auth(_user uuid, _seconds integer default 120)
returns void language sql security definer set search_path = '' as $$
  insert into public.demo_auth_unlocks (user_id, until) values (_user, now() + make_interval(secs => least(greatest(coalesce(_seconds, 120), 1), 600)))
  on conflict (user_id) do update set until = excluded.until
$$;
revoke all on function public.demo_unlock_auth(uuid, integer) from public, anon, authenticated;
grant execute on function public.demo_unlock_auth(uuid, integer) to service_role;

create or replace function public.protect_demo_auth()
returns trigger language plpgsql security definer set search_path = '' as $$
declare _unlocked boolean := exists (select 1 from public.demo_auth_unlocks u where u.user_id = old.id and u.until > now());
begin
  if _unlocked then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'DELETE' then
    if lower(coalesce(old.email, '')) = any(public.demo_persona_emails()) then raise exception 'code:demo_protected' using errcode = '42501'; end if;
    return old;
  end if;
  if lower(coalesce(old.email, '')) like '%@demo.saleem.app' and (
       new.email is distinct from old.email
    or new.encrypted_password is distinct from old.encrypted_password
    or new.phone is distinct from old.phone
    or (coalesce(new.email_change, '') <> '' and new.email_change is distinct from old.email_change)) then
    raise exception 'code:demo_protected' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.protect_demo_auth() from public, anon, authenticated;
drop trigger if exists protect_demo_auth on auth.users;
create trigger protect_demo_auth before update or delete on auth.users for each row execute function public.protect_demo_auth();

-- ---- 8. Sandbox visitor content ----------------------------------------------------------------------------------
-- Rows created in a sandbox org after demo_sandbox_orgs.seeded_at are visitor content (the demo seed sets it at the
-- end of every run; existing sandboxes count as seeded now). They are purged 24 h after creation.
alter table public.demo_sandbox_orgs add column if not exists seeded_at timestamptz;
update public.demo_sandbox_orgs set seeded_at = now() where seeded_at is null;

create or replace function public.demo_sandbox_purge()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d record; _cut timestamptz := now() - interval '24 hours'; _p int := 0; _n int;
begin
  perform set_config('saleem.erasure', 'on', true);
  for d in select org_id, seeded_at from public.demo_sandbox_orgs where seeded_at is not null loop
    _p := _p + public.erase_promotions(array(select id from public.promotions
      where org_id = d.org_id and created_at > d.seeded_at and created_at < _cut));
    delete from public.comments c using public.promotions p
     where p.id = c.promotion_id and p.org_id = d.org_id and c.created_at > d.seeded_at and c.created_at < _cut;
    delete from public.webhook_endpoints where org_id = d.org_id and created_at > d.seeded_at and created_at < _cut;
    delete from public.api_keys where org_id = d.org_id and created_at > d.seeded_at and created_at < _cut;
    delete from public.org_invites where org_id = d.org_id and created_at > d.seeded_at and created_at < _cut;
    -- People a visitor invited into the sandbox (never the personas).
    delete from public.org_members m where m.org_id = d.org_id and m.created_at > d.seeded_at and m.created_at < _cut
      and not public.is_demo_persona(m.user_id);
  end loop;
  get diagnostics _n = row_count;
  return jsonb_build_object('promotions', _p);
end $$;
revoke all on function public.demo_sandbox_purge() from public, anon, authenticated;
grant execute on function public.demo_sandbox_purge() to service_role;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'saleem-demo-purge';
    perform cron.schedule('saleem-demo-purge', '20 3 * * *', 'select public.demo_sandbox_purge()');
  end if;
end $$;

-- ---- 9. Webhooks ---------------------------------------------------------------------------------------------------
-- Destination check at save time (defence in depth; webhooks-deliver also resolves the host before each send).
create or replace function public.webhook_url_allowed(_url text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare _host text := lower(substring(coalesce(_url, '') from '^https://(\[[^\]/]*\]|[^/:?#\[\]@]+)(?:[:/?#]|$)'));
  _port text := substring(coalesce(_url, '') from '^https://(?:\[[^\]/]*\]|[^/:?#\[\]@]+):([0-9]+)');
  _ip inet;
begin
  if _host is null or _host = '' or coalesce(_url, '') ~ '^https://[^/]*@' then return false; end if;
  -- IPv6 literals: only a parseable public address is allowed.
  if left(_host, 1) = '[' then
    begin _ip := trim(both '[]' from _host)::inet; exception when others then return false; end;
  end if;
  if _port is not null and _port <> '443' then return false; end if;
  if _host in ('localhost', 'metadata', 'metadata.google.internal') or _host ~ '\.(local|internal|localhost|lan|home|corp)$' then return false; end if;
  begin _ip := trim(both '[]' from _host)::inet; exception when others then _ip := null; end;
  if _ip is not null and (
       _ip << '0.0.0.0/8' or _ip << '10.0.0.0/8' or _ip << '100.64.0.0/10' or _ip << '127.0.0.0/8' or _ip << '169.254.0.0/16'
    or _ip << '172.16.0.0/12' or _ip << '192.0.0.0/24' or _ip << '192.168.0.0/16' or _ip << '198.18.0.0/15' or _ip >= '224.0.0.0'::inet and family(_ip) = 4
    or _ip = '::1'::inet or _ip = '::'::inet or _ip << 'fc00::/7' or _ip << 'fe80::/10' or _ip << '::ffff:0:0/96') then
    return false;
  end if;
  return true;
end $$;
grant execute on function public.webhook_url_allowed(text) to authenticated, service_role;

create or replace function public.save_webhook_endpoint(_org uuid, _kind text, _url text, _events text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare _id uuid;
begin
  if not public.is_org_member(_org, array['owner', 'admin']::public.org_role[]) then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _kind = 'webhook' and not public.plan_feature(_org, 'webhooks') then raise exception 'code:plan_feature_missing' using errcode = 'P0001'; end if;
  if (_kind = 'webhook' and not public.org_feature(_org, 'api')) or (_kind in ('slack', 'teams') and not public.org_feature(_org, 'notifications_chat')) then
    raise exception 'code:feature_off' using errcode = 'P0001';
  end if;
  if coalesce(_url, '') !~ '^https://[^\s]+$' or not public.webhook_url_allowed(_url) then raise exception 'code:invalid_url' using errcode = 'P0001'; end if;
  insert into public.webhook_endpoints (org_id, kind, url, secret, events, created_by)
  values (_org, _kind, _url, encode(extensions.gen_random_bytes(24), 'hex'), _events, auth.uid()) returning id into _id;
  insert into public.audit_events (actor, action, target_table, target_id, meta) values (auth.uid(), 'webhook.create', 'webhook_endpoints', _id::text, jsonb_build_object('org_id', _org, 'kind', _kind, 'events', _events));
  return _id;
end $$;

-- Overlapping cron runs cannot send a delivery twice: due rows are claimed with SKIP LOCKED and leased 5 minutes
-- (webhook_attempt then sets the real next attempt).
create or replace function public.webhook_claim(_limit integer default 50)
returns table (id bigint, event text, payload jsonb, kind text, url text, secret text, active boolean)
language sql security definer set search_path = '' as $$
  with c as (
    select w.id from public.webhook_deliveries w
    where w.status = 'pending' and w.next_attempt_at <= now()
    order by w.next_attempt_at limit greatest(1, least(coalesce(_limit, 50), 200))
    for update skip locked),
  u as (
    update public.webhook_deliveries w set next_attempt_at = now() + interval '5 minutes'
    from c where w.id = c.id returning w.id, w.event, w.payload, w.endpoint_id)
  select u.id, u.event, u.payload, e.kind, e.url, e.secret, e.active
  from u left join public.webhook_endpoints e on e.id = u.endpoint_id
$$;
revoke all on function public.webhook_claim(integer) from public, anon, authenticated;
grant execute on function public.webhook_claim(integer) to service_role;

-- ---- 10. Account deletion ------------------------------------------------------------------------------------------
-- One transaction: organisations the user created are handed to a co-owner (or erased when the user was alone),
-- personal promotions and their trail are erased, rows that would cascade org data away are reassigned, then the
-- auth user is deleted (profile, memberships, notifications, personal workspace and subscriptions cascade). Org
-- versions the user uploaded stay with the organisation (uploader becomes null); immutable review rows keep the actor
-- id as a tombstone. Returns the storage folders ("<user>/<version>") to remove afterwards.
create or replace function public.delete_account_data(_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o record; _other uuid; _folders text[] := '{}'; _orgs int := 0; _personal int := 0;
begin
  if _user is null or not exists (select 1 from auth.users where id = _user) then raise exception 'code:not_found' using errcode = 'P0001'; end if;
  if public.is_demo_persona(_user) then raise exception 'code:demo_protected' using errcode = '42501'; end if;
  perform set_config('saleem.erasure', 'on', true);

  -- Sole owner of an organisation that still has other members: transfer first.
  for o in select m.org_id from public.org_members m where m.user_id = _user and m.role = 'owner' loop
    if not exists (select 1 from public.org_members x where x.org_id = o.org_id and x.role = 'owner' and x.user_id <> _user)
       and exists (select 1 from public.org_members x where x.org_id = o.org_id and x.user_id <> _user) then
      raise exception 'code:transfer_ownership_first' using errcode = 'P0001', detail = o.org_id::text;
    end if;
  end loop;

  for o in select g.id from public.organizations g where g.created_by = _user
           or g.id in (select m.org_id from public.org_members m where m.user_id = _user and m.role = 'owner') loop
    select x.user_id into _other from public.org_members x where x.org_id = o.id and x.role = 'owner' and x.user_id <> _user limit 1;
    if _other is not null then
      update public.organizations set created_by = _other where id = o.id and created_by = _user;
      update public.campaigns set created_by = _other where org_id = o.id and created_by = _user;
      update public.org_rule_overrides set created_by = _other where org_id = o.id and created_by = _user;
    elsif not exists (select 1 from public.org_members x where x.org_id = o.id and x.user_id <> _user) then
      _folders := _folders || array(select coalesce(s.user_id::text, '_') || '/' || s.id from public.submissions s where s.org_id = o.id);
      perform public.erase_promotions(array(select p.id from public.promotions p where p.org_id = o.id));
      delete from public.organizations where id = o.id;
      _orgs := _orgs + 1;
    end if;
  end loop;
  -- Org rows the user created that would cascade away with the account: an owner of that org takes them over.
  update public.campaigns c set created_by = (select x.user_id from public.org_members x where x.org_id = c.org_id and x.role = 'owner' and x.user_id <> _user limit 1)
   where c.created_by = _user and exists (select 1 from public.org_members x where x.org_id = c.org_id and x.role = 'owner' and x.user_id <> _user);
  update public.org_rule_overrides c set created_by = (select x.user_id from public.org_members x where x.org_id = c.org_id and x.role = 'owner' and x.user_id <> _user limit 1)
   where c.created_by = _user and exists (select 1 from public.org_members x where x.org_id = c.org_id and x.role = 'owner' and x.user_id <> _user);

  -- Personal content.
  _folders := _folders || array(select _user::text || '/' || s.id from public.submissions s where s.user_id = _user and s.org_id is null);
  _personal := public.erase_promotions(array(select p.id from public.promotions p where p.owner_id = _user and p.org_id is null));
  delete from public.finding_responses where submission_id in (select id from public.submissions where user_id = _user and org_id is null);
  delete from public.review_events where submission_id in (select id from public.submissions where user_id = _user and org_id is null);
  delete from public.submissions where user_id = _user and org_id is null;

  delete from auth.users where id = _user;
  return jsonb_build_object('folders', to_jsonb(_folders), 'orgs_erased', _orgs, 'personal_promotions', _personal);
end $$;
revoke all on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;

-- ---- 11. Oracles and least privilege -----------------------------------------------------------------------------
-- org_role_of answers about the caller, or about a co-member (audit L2). The service role and definer callers that
-- pass the caller's own id are unchanged.
create or replace function public.org_role_of(_org uuid, _uid uuid default auth.uid())
returns public.org_role language sql stable security definer set search_path = public as $$
  select m.role from public.org_members m
  where m.org_id = _org and m.user_id = _uid
    and (auth.uid() is null or _uid = auth.uid()
         or exists (select 1 from public.org_members c where c.org_id = _org and c.user_id = auth.uid()))
$$;

create or replace function public.approval_blockers(_pid uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare p public.promotions; _settings public.org_settings; _run uuid; _out text[] := '{}'; _n int; _status text;
begin
  select * into p from public.promotions where id = _pid;
  -- Members (and other readers) of the promotion only; others learn nothing (audit D4).
  if p.id is null or (auth.uid() is not null and not public.can_read_promotion(_pid)) then return array['not_found']; end if;
  select status::text into _status from public.submissions where id = p.current_version_id;
  if _status is distinct from 'done' then _out := array_append(_out, ('analysis_not_done:' || coalesce(_status, 'none'))::text); end if;
  _run := public.latest_run_id(p.current_version_id);
  select * into _settings from public.org_settings where org_id = p.org_id;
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
end $$;

-- Helpers anon never needs (audit D3/L3). Kept for anon: the public pages' RPCs (get_shared_report,
-- verify_compliance_log, partner_link_info, can_read_promotion, recommend_authorities, authority_coverage,
-- plan_catalog, rulebook_coverage, rule_effective_status, submit_share_review) and the functions that anon-visible
-- RLS policies and CHECK constraints call (can_read_submission, has_role, valid_authorities).
revoke execute on function public.is_org_member(uuid, public.org_role[]), public.org_role_of(uuid, uuid),
  public.can_use_studio(uuid), public.owns_submission(uuid),
  public.create_partner_link(uuid, text, uuid[], text[], text, text), public.decide_partner_access(uuid, uuid, boolean),
  public.partner_create_promotion(text, text, uuid, text[], public.communication_type), public.partner_join(text, boolean),
  public.partner_open_states(), public.set_partner_link_active(uuid, boolean),
  public.business_days_between(timestamptz, timestamptz, integer[]), public.saudi_business_day_after(timestamptz, date[]),
  public.guess_rule_category(text, text), public.ar_token(text), public.normalize_ar_sql(text), public.text_overlap(text, text),
  public.self_approval_default_blocked_packs(), public.approval_blockers(uuid)
from public, anon;
grant execute on function public.is_org_member(uuid, public.org_role[]), public.org_role_of(uuid, uuid),
  public.can_use_studio(uuid), public.owns_submission(uuid),
  public.create_partner_link(uuid, text, uuid[], text[], text, text), public.decide_partner_access(uuid, uuid, boolean),
  public.partner_create_promotion(text, text, uuid, text[], public.communication_type), public.partner_join(text, boolean),
  public.partner_open_states(), public.set_partner_link_active(uuid, boolean),
  public.business_days_between(timestamptz, timestamptz, integer[]), public.saudi_business_day_after(timestamptz, date[]),
  public.guess_rule_category(text, text), public.ar_token(text), public.normalize_ar_sql(text), public.text_overlap(text, text),
  public.self_approval_default_blocked_packs(), public.approval_blockers(uuid)
to authenticated, service_role;
-- Trigger functions are never called directly (triggers do not check EXECUTE): hygiene only.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;
