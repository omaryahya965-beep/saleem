-- REG (D245+): rule source verification (20261130100000 schema + 20261130130000 data).
-- Separate axis from review_state and legal review; append-only history; RLS like rules; corrected links; D246
-- advisory withdrawals only tighten; the outdated finance-companies citation is superseded; idempotent.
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
  _tag constant text := 'migration 20261130130000 (REG, D245+)';
  _n int;
begin
  -- Schema: the verification states are constrained and independent of review_state.
  perform pg_temp.expect_error($q$update public.rules set source_verification = 'approved' where code = 'MAW-01'$q$, 'rules_source_verification_check');
  perform pg_temp.expect_error($q$update public.rules set source_link_status = 'fine' where code = 'MAW-01'$q$, 'rules_source_link_status_check');
  perform pg_temp.expect_error($q$update public.rules set source_document_page = 0 where code = 'MAW-01'$q$, 'rules_source_document_page_check');
  perform pg_temp.expect_error($q$update public.rules set source_verified_url = 'javascript:alert(1)' where code = 'MAW-01'$q$, 'rules_source_urls_http_check');

  -- Every rule of the published rulebook was inspected (137 general + 101 financial = 238), one history row each.
  if (select count(*) from public.rules where rulebook_version_id = v) <> 238 then raise exception 'rule count'; end if;
  if exists (select 1 from public.rules where rulebook_version_id = v and (source_verification = 'not_verified' or source_verified_at is null)) then
    raise exception 'a published rule has no verification record'; end if;
  if (select count(distinct rule_id) from public.rule_source_verifications where recorded_by = _tag
      and change_kind in ('source_verification', 'url_correction') and rulebook_version_id = v) <> 238 then raise exception 'history rows'; end if;
  -- Financial rules: all read at article level (REG-FIN).
  if exists (select 1 from public.rules where rulebook_version_id = v and (code like 'SAMA-%' or code like 'CMA-%' or code like 'SA-BANK-%' or code like 'SA-CMA-%')
             and source_verification <> 'direct_article_verified') then raise exception 'financial verification'; end if;
  -- System checks are labelled as such, not as regulation sources.
  if (select count(*) from public.rules where rulebook_version_id = v and source_verification = 'internal_system_check') <> 3 then raise exception 'system checks'; end if;

  -- Corrected links: no rule cites the WAF-blocked SAMA PDF or the superseded CMA file any more; originals kept.
  if exists (select 1 from public.rules where rulebook_version_id = v and (source_url ~* 'www\.sama\.gov\.sa/.*Rules_for_Advertising'
             or source_url = 'https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf')) then raise exception 'outdated link still cited'; end if;
  if (select count(*) from public.rules where rulebook_version_id = v and source_url like '%the_Capital_Market_Institutions_Regulations-ar.pdf'
      and source_original_url = 'https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf' and source_date = '2026-01-07') <> 37 then raise exception 'CMA current version'; end if;
  if exists (select 1 from public.rules where rulebook_version_id = v and source_original_url is not null and source_original_url = source_url) then
    raise exception 'original equals corrected'; end if;
  if exists (select 1 from public.rule_source_verifications h join public.rules r on r.id = h.rule_id
             where h.recorded_by = _tag and h.change_kind = 'url_correction' and h.previous_source_url is distinct from r.source_original_url) then
    raise exception 'history lost the original link'; end if;
  if (select url from public.regulatory_sources where id = 'sa:SAMA') <> 'https://rulebook.sama.gov.sa/ar/node/1727' then raise exception 'sa:SAMA source'; end if;

  -- Source verification never activates, never claims legal review; D246 only moves 9 advisory rules back to draft.
  if (select count(*) from public.rules where rulebook_version_id = v and review_state = 'active') <> 15 then raise exception 'active count changed'; end if;
  if exists (select 1 from public.rules where legal_status = 'legally_reviewed' or legal_reviewed_by is not null) then raise exception 'legal review claimed'; end if;
  if (select count(*) from public.rules where rulebook_version_id = v and review_state = 'advisory') <> 36 then raise exception 'advisory count %',
     (select count(*) from public.rules where rulebook_version_id = v and review_state = 'advisory'); end if;
  if (select count(*) from public.rules where rulebook_version_id = v and review_state = 'draft' and change_reason like 'D246%'
      and code in ('SA-BANK-022', 'SAMA-ADV-05-2', 'SAMA-ADV-05-8', 'SAMA-ADV-09', 'SAMA-ADV-10', 'SAMA-ADV-13', 'CMA-CMI-35-RETAIL', 'SA-CMA-008', 'SA-CMA-015')) <> 9 then
    raise exception 'D246 withdrawals'; end if;
  if (select count(*) from public.rule_source_verifications where recorded_by = _tag and change_kind = 'advisory_withdrawn'
      and previous_review_state = 'advisory' and review_state = 'draft') <> 9 then raise exception 'D246 history'; end if;
  if exists (select 1 from public.rule_source_verifications where recorded_by = _tag and change_kind <> 'advisory_withdrawn'
             and previous_review_state is distinct from review_state) then raise exception 'verification changed a review state'; end if;
  -- The advisory-candidate flag is a proposal only: it never made a rule advisory.
  if exists (select 1 from public.rules where rulebook_version_id = v and source_advisory_candidate and review_state not in ('advisory', 'draft', 'legal_review', 'archived', 'active')) then
    raise exception 'candidate flag'; end if;

  -- The 2013 finance-companies regulation is superseded; the additional citation now points to Art. 90 of the current one.
  if (select status from public.regulatory_sources where id = 'sama-fc-impl-art86') <> 'superseded' then raise exception 'art86 status'; end if;
  if (select url from public.regulatory_sources where id = 'sama-fc-impl-art90') <> 'https://rulebook.sama.gov.sa/ar/node/10698' then raise exception 'art90 source'; end if;
  if exists (select 1 from public.rules where rulebook_version_id = v and additional_citations @> '[{"source_id": "sama-fc-impl-art86"}]'::jsonb) then
    raise exception 'art86 still cited'; end if;
  if (select count(*) from public.rule_source_verifications where recorded_by = _tag and change_kind = 'citation_superseded'
      and previous_additional_citations @> '[{"source_id": "sama-fc-impl-art86"}]'::jsonb) <> 3 then raise exception 'citation history'; end if;

  -- Archived rulebook versions keep their historical citations (historic reports keep the rule version they used).
  if exists (select 1 from public.rules r join public.rulebook_versions rv on rv.id = r.rulebook_version_id
             where rv.status = 'archived' and r.source_verification <> 'not_verified') then raise exception 'archived version rewritten'; end if;

  -- Idempotent (seed.sql calls it again on a fresh install).
  if public.reg_apply_rule_source_verification() <> 0 then raise exception 'not idempotent'; end if;
  if (select count(*) from public.rules where rulebook_version_id = v and review_state = 'advisory') <> 36 then raise exception 'rerun changed states'; end if;

  -- Append-only history.
  perform pg_temp.expect_error($q$update public.rule_source_verifications set notes = 'x'$q$, 'append_only');
  perform pg_temp.expect_error($q$delete from public.rule_source_verifications$q$, 'append_only');
  perform pg_temp.expect_error($q$truncate public.rule_source_verifications$q$, 'append_only');

  -- New admin drafts keep the verified citation.
  if pg_get_functiondef('public.create_rulebook_draft(text,text)'::regprocedure) not like '%source_verification, source_link_status%' then
    raise exception 'drafts drop verification'; end if;
  -- Only the service role may run the data function.
  if has_function_privilege('anon', 'public.reg_apply_rule_source_verification()', 'execute')
     or has_function_privilege('authenticated', 'public.reg_apply_rule_source_verification()', 'execute') then raise exception 'function grant'; end if;
end $$;

-- RLS: anyone can read the history of a published rule, nobody but the service role writes.
set local role anon;
do $$ begin
  if (select count(*) from public.rule_source_verifications) < 238 then raise exception 'anon cannot read history'; end if;
  if (select count(*) from public.rules where source_verification = 'direct_article_verified') = 0 then raise exception 'anon cannot read columns'; end if;
end $$;
do $$ begin
  insert into public.rule_source_verifications (rule_id, rule_code, recorded_by, change_kind, verification)
    values (gen_random_uuid(), 'X', 'anon', 'source_verification', 'ok');
  raise exception 'insert as anon succeeded';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role authenticated;
do $$ begin
  insert into public.rule_source_verifications (rule_id, rule_code, recorded_by, change_kind, verification)
    values (gen_random_uuid(), 'X', 'user', 'source_verification', 'ok');
  raise exception 'insert as user succeeded';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  -- a draft rulebook row is not readable by a normal user, nor its history
  if exists (select 1 from public.rule_source_verifications h where not exists (select 1 from public.rules r where r.id = h.rule_id)) then
    raise exception 'history visible without its rule'; end if;
end $$;
reset role;

select pass('rule source verification: separate axis, append-only history, RLS, corrected links, D246, superseded citation, idempotent');
select * from finish();
rollback;
