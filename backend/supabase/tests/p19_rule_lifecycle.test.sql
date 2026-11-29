-- Transformation C3: canonical rule lifecycle. Effective status table, the advisory selection criteria hold for every
-- advisory rule, nothing new is active and nothing claims a legal review, archived/draft rules are not evaluated,
-- coverage readers use the canonical status, honest source metadata, public coverage for anon.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

create or replace function pg_temp.expect_error(_sql text, _code text) returns void language plpgsql as $$
begin
  execute _sql;
  raise exception 'expected % but the statement succeeded: %', _code, _sql;
exception when others then
  if sqlerrm not like '%' || _code || '%' then raise exception 'expected %, got %: %', _code, sqlerrm, _sql; end if;
end $$;

do $$
declare v uuid := (select id from public.rulebook_versions where status = 'published' order by published_at desc nulls last limit 1);
  _n int;
begin
  -- The C3 table.
  if public.rule_effective_status('active', false, 'legally_reviewed', 'sa-cma') <> 'inactive'
     or public.rule_effective_status('archived', true, null, 'sa-haj') <> 'archived'
     or public.rule_effective_status('draft', true, null, 'sa-bank') <> 'draft'
     or public.rule_effective_status('legal_review', true, null, 'sa-bank') <> 'legal_review'
     or public.rule_effective_status('advisory', true, 'illustrative_pending_review', 'sa-bank') <> 'advisory'
     or public.rule_effective_status('active', true, 'illustrative_pending_review', 'sa-system') <> 'system'
     or public.rule_effective_status('active', true, 'legally_reviewed', 'sa-cma') <> 'applied'
     or public.rule_effective_status('active', true, 'illustrative_pending_review', 'sa-gmedia-creators') <> 'applied_illustrative' then
    raise exception 'effective status table';
  end if;

  -- Re-verified counts of the published rulebook (238 rules; 15 applied, 36 advisory (D246), 183 draft, 4 archived).
  if (select count(*) from public.rules where rulebook_version_id = v) <> 238 then raise exception 'rule count %', (select count(*) from public.rules where rulebook_version_id = v); end if;
  if (select count(*) from public.rules where rulebook_version_id = v and review_state = 'active') <> 15 then raise exception 'active count changed'; end if;
  if (select count(*) from public.rules where rulebook_version_id = v and review_state = 'advisory') <> 36 then raise exception 'advisory count'; end if;
  if (select count(*) from public.rules where rulebook_version_id = v and review_state = 'archived') <> 4 then raise exception 'archived count'; end if;
  -- The 15 applied rules are the illustrative creator rules and the system checks, nothing else.
  if exists (select 1 from public.rules where rulebook_version_id = v and review_state = 'active'
             and code not in ('MAW-01','MAW-02','MAW-03','MAW-04','CNT-01','CNT-02','CNT-03','CNT-04','CNT-05','CNT-06','AI-01','COM-01',
                              'SYS-INJECTION','SYS-CLAIMS','SYS-DISCLAIMERS')) then raise exception 'unexpected active rule'; end if;
  if exists (select 1 from public.rules where review_state = 'active' and legal_status = 'legally_reviewed') then raise exception 'no rule is legally reviewed'; end if;

  -- Every advisory rule meets the criteria and claims no legal review.
  select count(*) into _n from public.rules r left join public.regulatory_sources s on s.id = r.regulatory_source_id
  where r.review_state = 'advisory' and not (
    s.url ~* '^https://([a-z0-9-]+\.)*gov\.sa(/|$)'
    and coalesce(trim(r.official_text_ar), '') <> ''
    and (r.check_mode in ('content', 'hybrid') or (r.check_mode is null and r.check_kind in ('llm', 'deterministic', 'hybrid')))
    and r.legal_reviewed_by is null and r.legal_reviewed_at is null and r.legal_status = 'illustrative_pending_review'
    and nullif(trim(r.article_ref), '') is not null);
  if _n > 0 then raise exception '% advisory rules break the criteria', _n; end if;
  -- Only financial authorities qualified (SAMA 19, CMA 17 after D246); tourism, e-commerce and media have no official text yet.
  if (select string_agg(a || ':' || n, ',' order by a) from (select p.authority a, count(*) n from public.rules r join public.rule_packs p on p.code = r.pack
      where r.rulebook_version_id = v and r.review_state = 'advisory' group by 1) x) <> 'CMA:17,SAMA:19' then raise exception 'advisory per authority'; end if;
  -- No verified duplicate pair is evaluated twice.
  if exists (select 1 from public.rule_mappings m join public.rules a on a.code = m.old_code and a.rulebook_version_id = v
             join public.rules b on b.code = m.new_code and b.rulebook_version_id = v
             where m.verified_classification = 'verified_equivalent' and a.review_state = 'advisory' and b.review_state = 'advisory') then
    raise exception 'duplicate pair both advisory'; end if;
  -- Workflow/document rules stay draft even with an official text.
  if exists (select 1 from public.rules where review_state = 'advisory' and (check_mode in ('workflow', 'document') or check_kind = 'workflow')) then
    raise exception 'workflow rule advisory'; end if;
  if (select review_state from public.rules where rulebook_version_id = v and code = 'SAMA-ADV-11') <> 'draft' then raise exception 'SAMA-ADV-11 is a workflow rule'; end if;

  -- Source metadata: in_force only with an opened official text; no non-authority or dead links on applied rules.
  if exists (select 1 from public.regulatory_sources where status = 'in_force' and verification <> 'official_text_opened') then raise exception 'in_force unconfirmed'; end if;
  if exists (select 1 from public.regulatory_sources where url ~* 'mawthooq\.sa|gcam\.gov\.sa') then raise exception 'source link'; end if;
  if exists (select 1 from public.rules where rulebook_version_id = v and source_url ~* '(www\.)?mawthooq\.sa|gcam\.gov\.sa') then raise exception 'rule link'; end if;
  if (select citation_scope from public.rules where rulebook_version_id = v and code = 'CNT-01') <> 'homepage'
     or (select citation_scope from public.rules where rulebook_version_id = v and code = 'COM-01') <> 'article' then raise exception 'citation scope'; end if;

  -- Coverage readers use the canonical status.
  if (select advisory_rules from public.authority_coverage() where authority = 'SAMA') <> 19
     or (select active_rules from public.authority_coverage() where authority = 'SAMA') <> 0
     or (select active_rules from public.authority_coverage() where authority = 'GMEDIA') <> 10
     or (select draft_rules from public.authority_coverage() where authority = 'MOHU') <> 0 then raise exception 'authority_coverage'; end if;
  if (select sum(rules) from public.rulebook_coverage() where authority = 'MOHU' and effective_status = 'archived') <> 4 then raise exception 'archived Hajj'; end if;
  if exists (select 1 from public.rulebook_coverage() where authority = 'SFDA' and effective_status in ('advisory', 'applied', 'applied_illustrative', 'system')) then
    raise exception 'SFDA is draft only'; end if;
  if (select rules from public.rulebook_coverage() where authority = 'SAMA' and sector = 'banking' and effective_status = 'advisory') < 19 then raise exception 'SAMA banking advisory'; end if;
  if (select rules from public.rulebook_coverage() where authority = 'INTERNAL' and sector = 'general' and effective_status = 'system') <> 3 then raise exception 'system checks'; end if;
  if not has_function_privilege('anon', 'public.rulebook_coverage()', 'execute') or not has_function_privilege('anon', 'public.authority_coverage()', 'execute')
     or not has_function_privilege('anon', 'public.rule_effective_status(text, boolean, text, text)', 'execute') then raise exception 'public coverage'; end if;

  -- The state tool: advisory needs the official text; the constraint knows the state.
  perform pg_temp.expect_error($q$update public.rules set review_state = 'in_force' where code = 'SA-BANK-001'$q$, 'rules_review_state_check');
end $$;

-- Coverage is readable without signing in.
set local role anon;
do $$ begin
  if (select count(*) from public.rulebook_coverage()) = 0 then raise exception 'anon coverage'; end if;
end $$;
reset role;

select pass('rule lifecycle: effective status, advisory criteria, counts, no legal claims, source metadata, coverage');
select * from finish();
rollback;
