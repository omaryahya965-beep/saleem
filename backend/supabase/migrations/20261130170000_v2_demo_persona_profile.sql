-- QA3-1 (D252): visitors of the shared demo personas could rename them (profiles.display_name, auth user metadata), and
-- every later visitor saw the new name. D236 already protects their email, password, phone, role and membership.
--
-- 1. profiles: a client request (auth.uid() set) may not change a persona's display name, Mawthooq licence number or
--    platforms. Service-role work (demo seed, edge functions) has no auth.uid() and is unaffected.
-- 2. auth.users: a persona's user metadata keeps its stored value unless the account was unlocked by the service role
--    (demo_unlock_auth, used by the seed). The change is dropped silently instead of raising, so sign-in can never fail
--    here even if the auth server rewrites metadata during login.

create or replace function public.protect_demo_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and public.is_demo_persona(old.id) and (
       new.display_name is distinct from old.display_name
    or new.mawthooq_license_no is distinct from old.mawthooq_license_no
    or new.platforms is distinct from old.platforms) then
    raise exception 'code:demo_protected' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.protect_demo_profile() from public, anon, authenticated;
drop trigger if exists protect_demo_profile on public.profiles;
create trigger protect_demo_profile before update on public.profiles
  for each row execute function public.protect_demo_profile();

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
  -- D252: the shared personas keep their name and other user metadata.
  if lower(coalesce(old.email, '')) = any(public.demo_persona_emails()) then
    new.raw_user_meta_data := old.raw_user_meta_data;
  end if;
  return new;
end $$;
revoke all on function public.protect_demo_auth() from public, anon, authenticated;
