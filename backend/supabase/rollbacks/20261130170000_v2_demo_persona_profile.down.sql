-- Rollback of 20261130170000_v2_demo_persona_profile: drop the profile guard and restore protect_demo_auth as defined
-- in 20261129140000_v2_security.
drop trigger if exists protect_demo_profile on public.profiles;
drop function if exists public.protect_demo_profile();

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
