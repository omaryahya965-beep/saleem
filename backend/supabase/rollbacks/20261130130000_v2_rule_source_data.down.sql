-- Rollback of 20261130130000_v2_rule_source_data.sql (REG). Run before rolling back 20261130100000.
-- Restores, from the history rows this migration wrote, every rule value it changed (source_url, article_ref,
-- review_state of the D246 rules, additional_citations), clears the verification metadata it wrote, restores the
-- four regulatory_sources rows to their previous links and status, drops the new Art. 90 source, and removes the
-- migration's own history rows (the append-only trigger is disabled for this one statement only).
begin;

-- 1. Rules, newest change first per row (a row can have a verification row and a withdrawal / citation row).
update public.rules r set additional_citations = h.previous_additional_citations
from public.rule_source_verifications h
where h.rule_id = r.id and h.recorded_by = 'migration 20261130130000 (REG, D245+)' and h.change_kind = 'citation_superseded';

update public.rules r set review_state = h.previous_review_state, change_reason = null
from public.rule_source_verifications h
where h.rule_id = r.id and h.recorded_by = 'migration 20261130130000 (REG, D245+)' and h.change_kind = 'advisory_withdrawn'
  and r.review_state = 'draft';

update public.rules r set
  source_url = h.previous_source_url,
  article_ref = h.previous_article_ref,
  source_original_url = null,
  source_verified_url = null,
  source_title = null,
  source_document_page = null,
  source_verification = 'not_verified',
  source_link_status = 'not_checked',
  source_verified_at = null,
  source_effective_date = null,
  source_version = null,
  source_evidence = null,
  source_verification_notes = null,
  source_advisory_candidate = false
from public.rule_source_verifications h
where h.rule_id = r.id and h.recorded_by = 'migration 20261130130000 (REG, D245+)'
  and h.change_kind in ('source_verification', 'url_correction');

-- source_date was only filled where it was empty (CMA 2026-01-07 version); restore the empty value.
update public.rules set source_date = null
where source_date = '2026-01-07' and source_url like '%the_Capital_Market_Institutions_Regulations%';

-- 2. Sources.
update public.regulatory_sources set url = 'https://www.sama.gov.sa/ar-sa/LawsRegulations/ConsumerProtectionRules/Rules_for_Advertising_Products_and_Services_Provided_by_Financial_Institutions-AR.pdf',
  notes = regexp_replace(notes, ' ?REG \(2026-11-29\):.*$', '')
where id = 'sa:SAMA' and url = 'https://rulebook.sama.gov.sa/ar/node/1727';
update public.regulatory_sources set url = 'https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf',
  identifiers = null, notes = regexp_replace(notes, ' ?REG \(2026-11-29\):.*$', '')
where id = 'sa:CMA' and url like '%the_Capital_Market_Institutions_Regulations-ar.pdf';
update public.regulatory_sources set url = 'https://sdaia.gov.sa', identifiers = 'guideline',
  notes = regexp_replace(notes, ' ?REG \(2026-11-29\):.*$', '')
where id = 'sdaia-deepfakes' and url like '%GuidelinesOnDeepfakeEthics.pdf';
update public.regulatory_sources set status = 'unknown', notes = regexp_replace(notes, ' ?REG \(2026-11-29\):.*$', '')
where id = 'sama-fc-impl-art86' and status = 'superseded';
delete from public.regulatory_sources s where s.id = 'sama-fc-impl-art90'
  and not exists (select 1 from public.rules r where r.regulatory_source_id = s.id
                  or r.additional_citations @> '[{"source_id": "sama-fc-impl-art90"}]'::jsonb);

-- 3. The migration's history rows and its function.
alter table public.rule_source_verifications disable trigger rule_source_verifications_no_update;
delete from public.rule_source_verifications where recorded_by = 'migration 20261130130000 (REG, D245+)';
alter table public.rule_source_verifications enable trigger rule_source_verifications_no_update;
drop function if exists public.reg_apply_rule_source_verification();
commit;
