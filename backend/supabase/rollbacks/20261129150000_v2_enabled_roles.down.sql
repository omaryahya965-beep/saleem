-- Rollback of 20261129150000_v2_enabled_roles (D241): the role toggles go back to frontend-only (enabled_roles in
-- org_settings.features is kept as data; nothing reads it on the server any more).
begin;
drop trigger if exists org_members_role_enabled on public.org_members;
drop trigger if exists org_invites_role_enabled on public.org_invites;
drop function if exists public.set_enabled_roles(uuid, public.org_role[]);
drop function if exists public.enforce_enabled_role();
drop function if exists public.org_role_enabled(uuid, public.org_role);
commit;
