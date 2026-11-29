-- Rollback of 20261130100000_v2_rule_source_verification.sql (REG). Roll back 20261130130000 first (newest first).
-- Drops the verification history and the verification columns (their data goes with them: take the backup first,
-- RELEASE_PLAN.md §1) and restores create_rulebook_draft as defined by 20261117020100.
begin;
drop table if exists public.rule_source_verifications;
drop function if exists public.rule_source_verifications_append_only();

alter table public.rules drop constraint if exists rules_source_verification_check;
alter table public.rules drop constraint if exists rules_source_link_status_check;
alter table public.rules drop constraint if exists rules_source_document_page_check;
alter table public.rules drop constraint if exists rules_source_urls_http_check;
alter table public.rules
  drop column if exists source_original_url,
  drop column if exists source_verified_url,
  drop column if exists source_title,
  drop column if exists source_document_page,
  drop column if exists source_verification,
  drop column if exists source_link_status,
  drop column if exists source_verified_at,
  drop column if exists source_effective_date,
  drop column if exists source_version,
  drop column if exists source_evidence,
  drop column if exists source_verification_notes,
  drop column if exists source_advisory_candidate;

create or replace function public.create_rulebook_draft(_label text, _notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare _new uuid; _src uuid;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode = '42501'; end if;
  select id into _src from public.rulebook_versions where is_active limit 1;
  insert into public.rulebook_versions (version_label, notes, status, created_by) values (_label, _notes, 'draft', auth.uid()) returning id into _new;
  insert into public.rules (code, rulebook_version_id, category, title_ar, title_en, description_ar, description_en, source_name, source_name_en,
    source_url, source_date, check_type, default_severity, llm_instructions, applies_to_categories, is_active, legal_status, source_verified,
    pack, regulatory_source_id, article_ref, additional_citations, official_text_ar, summary_ar, summary_en, applicability, content_triggers,
    check_kind, deterministic_check, finding_type_on_fail, review_state, legal_reviewed_by, legal_reviewed_at, supersedes_rule_id)
  select code, _new, category, title_ar, title_en, description_ar, description_en, source_name, source_name_en,
    source_url, source_date, check_type, default_severity, llm_instructions, applies_to_categories, is_active, legal_status, source_verified,
    pack, regulatory_source_id, article_ref, additional_citations, official_text_ar, summary_ar, summary_en, applicability, content_triggers,
    check_kind, deterministic_check, finding_type_on_fail, review_state, legal_reviewed_by, legal_reviewed_at, id
  from public.rules where rulebook_version_id = _src;
  return _new;
end $$;
commit;
