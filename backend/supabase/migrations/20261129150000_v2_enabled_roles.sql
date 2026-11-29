-- D241: «the roles your organisation uses» (org_settings.features.enabled_roles) enforced server-side. The roles page
-- toggles used to change only the frontend pickers (audit: frontend-only control): a disabled role could still be
-- invited or assigned through the API. Now:
--   * a role is enabled when features.enabled_roles is absent (every role) or lists it; owner is always enabled
--   * inviting or assigning a disabled role is refused (code:role_disabled); service-role writes (seed) are exempt
--   * set_enabled_roles() replaces the client's read-modify-write of org_settings.features (which could overwrite a
--     concurrent change of another flag) with one atomic update; roles that members already hold stay enabled
-- Rollback: rollbacks/20261129150000_v2_enabled_roles.down.sql.

create or replace function public.org_role_enabled(_org uuid, _role public.org_role)
returns boolean language sql stable security definer set search_path = '' as $$
  select _role = 'owner'
      or coalesce(jsonb_typeof((select s.features -> 'enabled_roles' from public.org_settings s where s.org_id = _org)), 'null') <> 'array'
      or (select s.features -> 'enabled_roles' from public.org_settings s where s.org_id = _org) ? _role::text
$$;
revoke all on function public.org_role_enabled(uuid, public.org_role) from public, anon;
grant execute on function public.org_role_enabled(uuid, public.org_role) to authenticated, service_role;

create or replace function public.enforce_enabled_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.role is not distinct from old.role then return new; end if;
  -- The service role (demo seed, maintenance) is trusted; end users go through the check.
  if auth.uid() is null then return new; end if;
  if not public.org_role_enabled(new.org_id, new.role) then
    raise exception 'code:role_disabled' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.enforce_enabled_role() from public, anon, authenticated;

drop trigger if exists org_invites_role_enabled on public.org_invites;
create trigger org_invites_role_enabled before insert on public.org_invites
  for each row execute function public.enforce_enabled_role();
drop trigger if exists org_members_role_enabled on public.org_members;
create trigger org_members_role_enabled before insert or update of role on public.org_members
  for each row execute function public.enforce_enabled_role();

create or replace function public.set_enabled_roles(_org uuid, _roles public.org_role[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare _list text[];
begin
  if coalesce(public.org_can(_org, 'manage_members'), 'no') <> 'yes' then
    raise exception 'code:forbidden' using errcode = '42501';
  end if;
  select array_agg(distinct r::text order by r::text) into _list
  from unnest(coalesce(_roles, '{}') || array['owner']::public.org_role[]
              || array(select m.role from public.org_members m where m.org_id = _org)) r;
  update public.org_settings
     set features = jsonb_set(coalesce(features, '{}'::jsonb), '{enabled_roles}', to_jsonb(_list))
   where org_id = _org;
  insert into public.audit_events (actor, action, target_table, target_id, meta)
  values (auth.uid(), 'org.enabled_roles', 'org_settings', _org::text, jsonb_build_object('roles', to_jsonb(_list)));
  return to_jsonb(_list);
end $$;
revoke all on function public.set_enabled_roles(uuid, public.org_role[]) from public, anon;
grant execute on function public.set_enabled_roles(uuid, public.org_role[]) to authenticated;
