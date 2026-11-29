-- D252 (QA3-1): shared demo personas keep their profile (name, Mawthooq licence, platforms) and auth user metadata;
-- other users and service-role work are unaffected.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

-- The viewer persona (reuse the seeded account when present).
insert into auth.users (id, email)
select '26000000-0000-0000-0000-000000000001', 'viewer@demo.saleem.app'
where not exists (select 1 from auth.users where lower(email) = 'viewer@demo.saleem.app');
insert into auth.users (id, email) values ('26000000-0000-0000-0000-000000000002', 'someone@p26.test');
insert into public.profiles (id) select id from auth.users where lower(email) in ('viewer@demo.saleem.app', 'someone@p26.test')
on conflict (id) do nothing;

-- Resolved once as postgres: the authenticated role cannot read auth.users.
select set_config('p26.persona', (select id::text from auth.users where lower(email) = 'viewer@demo.saleem.app'), true);
create or replace function pg_temp.persona() returns uuid language sql as $$ select current_setting('p26.persona')::uuid $$;
create or replace function pg_temp.as_user(_u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', _u, true), set_config('request.jwt.claim.role', 'authenticated', true)
$$;
grant execute on function pg_temp.persona() to authenticated;

-- 1. The persona itself, through the API, cannot rename the shared account.
select pg_temp.as_user(pg_temp.persona()::text);
set local role authenticated;
select throws_like(
  format($q$update public.profiles set display_name = 'hijacked' where id = %L$q$, pg_temp.persona()),
  '%code:demo_protected%', 'a persona cannot change its display name');
select throws_like(
  format($q$update public.profiles set mawthooq_license_no = '999' where id = %L$q$, pg_temp.persona()),
  '%code:demo_protected%', 'a persona cannot change its Mawthooq licence number');

-- 2. Any other user still edits their own profile.
select pg_temp.as_user('26000000-0000-0000-0000-000000000002');
select lives_ok(
  $q$update public.profiles set display_name = 'My name' where id = '26000000-0000-0000-0000-000000000002'$q$,
  'an ordinary user can change their own display name');

-- 3. Service-role / seed work (no auth.uid()) is unaffected.
reset role;
select set_config('request.jwt.claim.sub', '', true);
select lives_ok(
  format($q$update public.profiles set display_name = 'Seeded viewer' where id = %L$q$, pg_temp.persona()),
  'the seed can set a persona''s name');

-- 4. Auth metadata of a persona keeps its stored value unless the account is unlocked.
select public.demo_unlock_auth(pg_temp.persona(), 60);
update auth.users set raw_user_meta_data = '{"display_name":"Seeded viewer"}'::jsonb where id = pg_temp.persona();
delete from public.demo_auth_unlocks where user_id = pg_temp.persona();
update auth.users set raw_user_meta_data = '{"display_name":"hijacked"}'::jsonb where id = pg_temp.persona();
select is((select raw_user_meta_data->>'display_name' from auth.users where id = pg_temp.persona()), 'Seeded viewer',
  'a locked persona keeps its user metadata');
select public.demo_unlock_auth(pg_temp.persona(), 60);
update auth.users set raw_user_meta_data = '{"display_name":"Reseeded"}'::jsonb where id = pg_temp.persona();
select is((select raw_user_meta_data->>'display_name' from auth.users where id = pg_temp.persona()), 'Reseeded',
  'an unlocked persona (seed) can be updated');

select * from finish();
rollback;
