-- Rollback of 20261129130000_v2_rule_lifecycle.sql (D210). Generated from a catalog diff on the isolated stack (master schema + this
-- migration) and verified: master + all pending migrations + every rollback in reverse = master's schema.
-- Run the rollbacks newest first, each in one transaction. Data written into objects this migration added
-- (new tables, new columns) is dropped with them; take the backup first (RELEASE_PLAN.md §1).
begin;
-- Manual (coordinator): parts a catalog diff cannot see (data, cron, a changed column).
-- The previous engine would apply 'advisory' rows as if they were active: they go back to draft first.
update public.rules set review_state = 'draft' where review_state = 'advisory';
drop function if exists public.rule_effective_status(text,boolean,text,text);
drop function if exists public.c3_fix_rule_metadata();
drop function if exists public.rulebook_coverage();
CREATE OR REPLACE FUNCTION public.set_rule_review_state(_rule uuid, _state text, _reason text, _official_text_ar text DEFAULT NULL::text, _reviewer text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare _r public.rules;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _state not in ('draft', 'legal_review', 'active', 'archived') then raise exception 'code:invalid_state' using errcode = 'P0001'; end if;
  if coalesce(trim(_reason), '') = '' then raise exception 'code:reason_required' using errcode = 'P0001'; end if;
  select * into _r from public.rules where id = _rule for update;
  if _r.id is null then raise exception 'code:not_found' using errcode = 'P0001'; end if;
  if _state = 'active' and (coalesce(trim(coalesce(_official_text_ar, _r.official_text_ar)), '') = '' or coalesce(trim(_reviewer), '') = '') then
    raise exception 'code:activation_requires_review' using errcode = 'P0001';
  end if;
  update public.rules set
    review_state = _state,
    change_reason = _reason,
    official_text_ar = coalesce(nullif(trim(_official_text_ar), ''), official_text_ar),
    legal_reviewed_by = case when _state = 'active' then trim(_reviewer) else legal_reviewed_by end,
    legal_reviewed_at = case when _state = 'active' then now() else legal_reviewed_at end
  where id = _rule;
end $function$;
drop function if exists public.authority_coverage(); -- its return type changed (advisory_rules)
CREATE OR REPLACE FUNCTION public.authority_coverage()
 RETURNS TABLE(authority text, packs jsonb, active_rules integer, draft_rules integer, in_force_sources integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with v as (select id from public.rulebook_versions where status = 'published' order by published_at desc nulls last limit 1)
  select p.authority,
         jsonb_agg(jsonb_build_object('code', p.code, 'name_ar', p.name_ar, 'name_en', p.name_en,
           'active', (select count(*) from public.rules r where r.pack = p.code and r.is_active and r.review_state = 'active'
                        and r.rulebook_version_id in (select id from v)),
           'draft', (select count(*) from public.rules r where r.pack = p.code and r.is_active and r.review_state in ('draft', 'legal_review')
                        and r.rulebook_version_id in (select id from v))) order by p.code),
         (select count(*) from public.rules r join public.rule_packs q on q.code = r.pack
           where q.authority = p.authority and r.is_active and r.review_state = 'active' and r.rulebook_version_id in (select id from v))::integer,
         (select count(*) from public.rules r join public.rule_packs q on q.code = r.pack
           where q.authority = p.authority and r.is_active and r.review_state in ('draft', 'legal_review') and r.rulebook_version_id in (select id from v))::integer,
         (select count(*) from public.regulatory_sources s where s.authority = p.authority and s.status = 'in_force')::integer
  from public.rule_packs p
  where p.authority not in ('INTERNAL', 'OTHER')
  group by p.authority
$function$;
revoke all on function public.authority_coverage() from public, anon, authenticated, service_role;
grant execute on function public.authority_coverage() to public;
grant execute on function public.authority_coverage() to anon;
grant execute on function public.authority_coverage() to authenticated;
grant execute on function public.authority_coverage() to service_role;
alter table public.rules drop constraint if exists "rules_review_state_check";
alter table public.rules add constraint "rules_review_state_check" CHECK ((review_state = ANY (ARRAY['draft'::text, 'legal_review'::text, 'active'::text, 'archived'::text]))) not valid;
alter table public.rules drop column if exists "citation_scope";
commit;
