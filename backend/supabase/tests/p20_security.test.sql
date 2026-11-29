-- Transformation C5: targeted security fixes. Media paths, create-ad side door, version delete, risk acceptor,
-- co-owners, demo persona protection (auth.users, sandbox membership), sandbox purge, webhook destinations and
-- claiming, transactional account deletion with review history, oracle RPCs and anon privileges.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

insert into auth.users (id, email) values
  ('20000000-0000-0000-0000-000000000001', 'owner1@sec.test'), ('20000000-0000-0000-0000-000000000002', 'owner2@sec.test'),
  ('20000000-0000-0000-0000-000000000003', 'admin@sec.test'), ('20000000-0000-0000-0000-000000000004', 'viewer@sec.test'),
  ('20000000-0000-0000-0000-000000000005', 'marketer@sec.test'), ('20000000-0000-0000-0000-000000000006', 'lead@sec.test'),
  ('20000000-0000-0000-0000-000000000007', 'outsider@sec.test'), ('20000000-0000-0000-0000-000000000008', 'leaver@sec.test');
insert into public.organizations (id, name, created_by) values ('30000000-0000-0000-0000-000000000001', 'Sec Org', '20000000-0000-0000-0000-000000000001');
insert into public.org_members (org_id, user_id, role, can_accept_risk) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'owner', false),
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'owner', false),
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', 'admin', false),
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', 'viewer', false),
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000005', 'creator', false),
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000006', 'compliance_lead', true);

create or replace function pg_temp.as_user(_u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', _u, true), set_config('request.jwt.claim.role', 'authenticated', true)
$$;
create or replace function pg_temp.expect_error(_sql text, _code text) returns void language plpgsql as $$
begin
  execute _sql;
  raise exception 'expected % but the statement succeeded: %', _code, _sql;
exception when others then
  if sqlerrm not like '%' || _code || '%' then raise exception 'expected %, got %: %', _code, sqlerrm, _sql; end if;
end $$;

set local role authenticated;
-- 1. Media paths: only <uid>/<version id>/…
select pg_temp.as_user('20000000-0000-0000-0000-000000000005');
do $$ begin
  perform pg_temp.expect_error($q$insert into public.submissions (id, user_id, kind, caption, platform, product_category, sha256, org_id, audio_path)
    values ('40000000-0000-0000-0000-000000000001', auth.uid(), 'video', 'x', 'x', 'beauty', 's1', '30000000-0000-0000-0000-000000000001',
            '20000000-0000-0000-0000-000000000007/41000000-0000-0000-0000-000000000009/audio.wav')$q$, 'code:invalid_media_path');
  insert into public.submissions (id, user_id, kind, caption, platform, product_category, sha256, org_id, file_path)
  values ('40000000-0000-0000-0000-000000000001', auth.uid(), 'video', 'x', 'x', 'beauty', 's1', '30000000-0000-0000-0000-000000000001',
          '20000000-0000-0000-0000-000000000005/40000000-0000-0000-0000-000000000001/original.mp4');
  -- Path columns are not client-updatable at all (column grants); the trigger also covers updates.
  perform pg_temp.expect_error($q$update public.submissions set thumbnail_path = 'someone/else/thumb.jpg' where id = '40000000-0000-0000-0000-000000000001'$q$, 'permission denied');
  -- 4. Direct delete is gone; the draft RPC keeps the behaviour (own draft without decisions).
  perform pg_temp.expect_error($q$delete from public.submissions where id = '40000000-0000-0000-0000-000000000001'$q$, 'permission denied');
end $$;
-- 3. Create-ad side door: a viewer (and a lead) cannot create an org ad by inserting a version.
select pg_temp.as_user('20000000-0000-0000-0000-000000000004');
do $$ begin
  perform pg_temp.expect_error($q$insert into public.submissions (id, user_id, kind, caption, platform, product_category, sha256, org_id)
    values ('40000000-0000-0000-0000-000000000002', auth.uid(), 'text', 'x', 'x', 'beauty', 's2', '30000000-0000-0000-0000-000000000001')$q$, 'code:forbidden');
end $$;
select pg_temp.as_user('20000000-0000-0000-0000-000000000006');
do $$ begin
  perform pg_temp.expect_error($q$insert into public.submissions (id, user_id, kind, caption, platform, product_category, sha256, org_id)
    values ('40000000-0000-0000-0000-000000000003', auth.uid(), 'text', 'x', 'x', 'beauty', 's3', '30000000-0000-0000-0000-000000000001')$q$, 'code:forbidden');
  -- Oracles: approval_blockers is answered for readers; org_role_of only about co-members.
  if public.org_role_of('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004') <> 'viewer' then raise exception 'co-member role'; end if;
end $$;
select pg_temp.as_user('20000000-0000-0000-0000-000000000007');
do $$ declare _pid uuid := (select promotion_id from public.submissions where id = '40000000-0000-0000-0000-000000000001'); begin
  if public.org_role_of('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001') is not null then raise exception 'org_role_of oracle'; end if;
  if public.approval_blockers(_pid) <> array['not_found'] then raise exception 'approval_blockers oracle'; end if;
end $$;
select pg_temp.as_user('20000000-0000-0000-0000-000000000005');
do $$ begin
  perform public.delete_draft_version('40000000-0000-0000-0000-000000000001');
  if exists (select 1 from public.submissions where id = '40000000-0000-0000-0000-000000000001') then raise exception 'draft not deleted'; end if;
  perform pg_temp.expect_error($q$select public.delete_draft_version('40000000-0000-0000-0000-000000000001')$q$, 'code:not_found');
end $$;

-- 5 + 6. Roles: an admin cannot demote or remove an owner; a role change clears the risk-acceptor flag.
select pg_temp.as_user('20000000-0000-0000-0000-000000000003');
do $$ begin
  perform pg_temp.expect_error($q$select public.set_org_member_role('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'viewer')$q$, 'forbidden');
  perform pg_temp.expect_error($q$select public.remove_org_member('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002')$q$, 'forbidden');
  perform public.set_org_member_role('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000006', 'reviewer');
end $$;
select pg_temp.as_user('20000000-0000-0000-0000-000000000001');
do $$ begin
  -- An owner may change a co-owner.
  perform public.set_org_member_role('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'admin');
end $$;
reset role;
do $$ begin
  if (select can_accept_risk from public.org_members where user_id = '20000000-0000-0000-0000-000000000006') then raise exception 'risk flag kept after role change'; end if;
  if position('accept_risk' in pg_get_functiondef('public.decide_risk(uuid, boolean, text)'::regprocedure)) = 0
     or position('risk_acceptance' in pg_get_functiondef('public.decide_risk(uuid, boolean, text)'::regprocedure)) = 0 then raise exception 'decide_risk re-checks'; end if;
end $$;

-- 7. Demo personas: auth changes refused unless the service unlocked them; sandbox membership protected.
insert into auth.users (id, email, encrypted_password) values
  ('20000000-0000-0000-0000-0000000000d1', 'viewer@demo.saleem.app', 'x'), ('20000000-0000-0000-0000-0000000000d2', 'owner@demo.saleem.app', 'x'),
  ('20000000-0000-0000-0000-0000000000d3', 'individual-abc@demo.saleem.app', 'x')
on conflict do nothing;
do $$
declare v uuid := (select id from auth.users where email = 'viewer@demo.saleem.app'); o uuid := (select id from auth.users where email = 'owner@demo.saleem.app');
  e uuid := (select id from auth.users where email = 'individual-abc@demo.saleem.app');
begin
  perform pg_temp.expect_error(format('update auth.users set encrypted_password = %L where id = %L', 'y', v), 'code:demo_protected');
  perform pg_temp.expect_error(format('update auth.users set email = %L where id = %L', 'me@evil.test', v), 'code:demo_protected');
  perform pg_temp.expect_error(format('update auth.users set email_change = %L where id = %L', 'me@evil.test', v), 'code:demo_protected');
  perform pg_temp.expect_error(format('update auth.users set encrypted_password = %L where id = %L', 'y', e), 'code:demo_protected');
  perform pg_temp.expect_error(format('delete from auth.users where id = %L', v), 'code:demo_protected');
  update auth.users set last_sign_in_at = now(), raw_user_meta_data = '{"display_name": "x"}' where id = v; -- sign-ins keep working
  perform public.demo_unlock_auth(v, 60);
  update auth.users set encrypted_password = 'seeded' where id = v;                                        -- the seed's reset
  perform pg_temp.expect_error(format('select public.delete_account_data(%L)', o), 'code:demo_protected');
  -- Sandbox: personas keep their role and membership.
  insert into public.organizations (id, name, created_by) values ('30000000-0000-0000-0000-0000000000d0', 'Sec Sandbox', o);
  insert into public.demo_sandbox_orgs (org_id, seeded_at) values ('30000000-0000-0000-0000-0000000000d0', now() - interval '3 days');
  insert into public.org_members (org_id, user_id, role) values ('30000000-0000-0000-0000-0000000000d0', o, 'owner'), ('30000000-0000-0000-0000-0000000000d0', v, 'viewer');
  perform set_config('request.jwt.claim.sub', o::text, true); perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform pg_temp.expect_error(format('select public.set_org_member_role(%L, %L, %L)', '30000000-0000-0000-0000-0000000000d0', v, 'admin'), 'code:demo_protected');
  perform pg_temp.expect_error(format('select public.remove_org_member(%L, %L)', '30000000-0000-0000-0000-0000000000d0', v), 'code:demo_protected');
  perform set_config('request.jwt.claim.sub', '', true); perform set_config('request.jwt.claim.role', '', true);
end $$;

-- 8. Sandbox purge: visitor content older than 24 h goes, seeded content and recent content stay.
do $$
declare o uuid := (select id from auth.users where email = 'owner@demo.saleem.app'); s uuid := '30000000-0000-0000-0000-0000000000d0';
begin
  insert into public.promotions (id, owner_id, org_id, title, created_at) values
    ('50000000-0000-0000-0000-000000000001', o, s, 'seeded', now() - interval '4 days'),
    ('50000000-0000-0000-0000-000000000002', o, s, 'visitor old', now() - interval '2 days'),
    ('50000000-0000-0000-0000-000000000003', o, s, 'visitor new', now() - interval '1 hour');
  insert into public.submissions (id, user_id, kind, caption, platform, product_category, sha256, promotion_id, org_id)
  values ('51000000-0000-0000-0000-000000000002', o, 'text', 'x', 'x', 'beauty', 'p2', '50000000-0000-0000-0000-000000000002', s);
  -- A review event exists (immutable): the purge still erases it.
  if not exists (select 1 from public.review_events where promotion_id = '50000000-0000-0000-0000-000000000002') then
    insert into public.review_events (promotion_id, event_type, actor_id) values ('50000000-0000-0000-0000-000000000002', 'comment', o);
  end if;
  perform public.demo_sandbox_purge();
  if not exists (select 1 from public.promotions where id = '50000000-0000-0000-0000-000000000001')
     or exists (select 1 from public.promotions where id = '50000000-0000-0000-0000-000000000002')
     or not exists (select 1 from public.promotions where id = '50000000-0000-0000-0000-000000000003') then raise exception 'sandbox purge'; end if;
  perform pg_temp.expect_error($q$delete from public.review_events where promotion_id = '50000000-0000-0000-0000-000000000003'$q$, 'code:immutable_record');
end $$;

-- 9. Webhooks.
do $$ declare _id bigint; begin
  if public.webhook_url_allowed('https://127.0.0.1/h') or public.webhook_url_allowed('https://169.254.169.254/latest/meta-data')
     or public.webhook_url_allowed('https://10.1.2.3/x') or public.webhook_url_allowed('https://[::1]/x') or public.webhook_url_allowed('https://localhost/x')
     or public.webhook_url_allowed('https://metadata.google.internal/x') or public.webhook_url_allowed('https://example.com:8080/x')
     or public.webhook_url_allowed('https://192.168.1.1/x') or not public.webhook_url_allowed('https://hooks.example.com/saleem') then
    raise exception 'webhook destination check'; end if;
  insert into public.webhook_endpoints (org_id, kind, url, secret, events) values ('30000000-0000-0000-0000-000000000001', 'webhook', 'https://hooks.example.com/a', 's', '{review.submitted}');
  insert into public.webhook_deliveries (endpoint_id, event, payload) select id, 'review.submitted', '{}' from public.webhook_endpoints where url = 'https://hooks.example.com/a' returning id into _id;
  if (select count(*) from public.webhook_claim(50) where id = _id) <> 1 then raise exception 'first claim'; end if;
  if (select count(*) from public.webhook_claim(50) where id = _id) <> 0 then raise exception 'a claimed delivery was claimed twice'; end if;
  if has_function_privilege('authenticated', 'public.webhook_claim(integer)', 'execute') then raise exception 'claim is service-only'; end if;
end $$;

-- 10. Account deletion with review history: immutable rows stay (actor tombstone), personal data goes, org stays.
do $$
declare u uuid := '20000000-0000-0000-0000-000000000008'; r jsonb; _pp uuid := '52000000-0000-0000-0000-000000000001';
  _op uuid := '52000000-0000-0000-0000-000000000002';
begin
  insert into public.org_members (org_id, user_id, role) values ('30000000-0000-0000-0000-000000000001', u, 'creator');
  insert into public.promotions (id, owner_id, org_id, title) values (_pp, u, null, 'personal'), (_op, u, '30000000-0000-0000-0000-000000000001', 'org ad');
  insert into public.submissions (id, user_id, kind, caption, platform, product_category, sha256, promotion_id) values
    ('53000000-0000-0000-0000-000000000001', u, 'text', 'x', 'x', 'beauty', 'a1', _pp),
    ('53000000-0000-0000-0000-000000000002', u, 'text', 'x', 'x', 'beauty', 'a2', _op);
  insert into public.review_events (promotion_id, event_type, actor_id) values (_op, 'comment', u);
  -- An organisation the leaver created alone is erased with them.
  insert into public.organizations (id, name, created_by) values ('30000000-0000-0000-0000-000000000009', 'Solo', u);
  insert into public.org_members (org_id, user_id, role) values ('30000000-0000-0000-0000-000000000009', u, 'owner');
  r := public.delete_account_data(u);
  if exists (select 1 from auth.users where id = u) then raise exception 'auth user kept'; end if;
  if exists (select 1 from public.promotions where id = _pp) then raise exception 'personal promotion kept'; end if;
  if not exists (select 1 from public.promotions where id = _op and owner_id is null) then raise exception 'org promotion lost'; end if;
  if not exists (select 1 from public.review_events where promotion_id = _op and actor_id = u) then raise exception 'review trail lost'; end if;
  if exists (select 1 from public.organizations where id = '30000000-0000-0000-0000-000000000009') then raise exception 'solo org kept'; end if;
  if not (r->'folders' ? (u::text || '/53000000-0000-0000-0000-000000000001')) then raise exception 'folders: %', r; end if;
  -- A sole owner with other members must transfer first.
  insert into public.organizations (id, name, created_by) values ('30000000-0000-0000-0000-00000000000a', 'Team', '20000000-0000-0000-0000-000000000007');
  insert into public.org_members (org_id, user_id, role) values ('30000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000007', 'owner'),
    ('30000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-000000000004', 'viewer');
  perform pg_temp.expect_error($q$select public.delete_account_data('20000000-0000-0000-0000-000000000007')$q$, 'code:transfer_ownership_first');
  if has_function_privilege('authenticated', 'public.delete_account_data(uuid)', 'execute') then raise exception 'service-only deletion'; end if;
end $$;

-- 11. Privileges: helpers not executable by anon; public pages keep theirs.
do $$ begin
  if has_function_privilege('anon', 'public.is_org_member(uuid, public.org_role[])', 'execute')
     or has_function_privilege('anon', 'public.org_role_of(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.partner_join(text, boolean)', 'execute')
     or has_function_privilege('anon', 'public.create_partner_link(uuid, text, uuid[], text[], text, text)', 'execute')
     or has_function_privilege('anon', 'public.approval_blockers(uuid)', 'execute')
     or has_function_privilege('anon', 'public.ai_allowance(uuid, text, uuid)', 'execute')
     or has_function_privilege('anon', 'public.my_usage()', 'execute') then raise exception 'anon can execute a helper'; end if;
  if not (has_function_privilege('anon', 'public.get_shared_report(text)', 'execute')
     and has_function_privilege('anon', 'public.partner_link_info(text)', 'execute')
     and has_function_privilege('anon', 'public.can_read_promotion(uuid)', 'execute')
     and has_function_privilege('anon', 'public.plan_catalog()', 'execute')
     and has_function_privilege('anon', 'public.rulebook_coverage()', 'execute')
     and has_function_privilege('anon', 'public.authority_coverage()', 'execute')) then raise exception 'public page RPC revoked'; end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.prorettype = 'trigger'::regtype and has_function_privilege('anon', p.oid, 'execute')) then
    raise exception 'trigger function executable by anon'; end if;
end $$;

select pass('security: media paths, side door, version delete, roles, demo personas, purge, webhooks, account deletion, privileges');
select * from finish();
rollback;
