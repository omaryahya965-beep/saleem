-- REG (D245+): rule source verification metadata, additive.
--
-- Reuses the existing columns: `source_url` (the link the rulebook shows; changed only when a broken/generic/wrong
-- link was corrected by a URL that was actually opened), `source_name`/`source_name_en`, `source_date`,
-- `article_ref` (the article/clause; refined only when the official text was read), `review_state` (lifecycle) and
-- the legal review columns (`legal_status`, `legal_reviewed_by/at`). Source verification is a separate axis: it
-- describes whether the cited official source was opened and supports the rule. It never changes `review_state`,
-- never activates a rule and is never a legal approval.
--
-- Adds only what was missing: the originally cited URL, the URL actually verified, the official document title,
-- the PDF page, the source verification state and link status (POLISH_CONTRACTS §6), last verified time, effective
-- date, version, evidence and notes, an advisory-candidate flag (a proposal; nothing reads it to evaluate), and an
-- append-only history table so later verifications never rewrite what an earlier report showed.
-- Rollback: rollbacks/20261130100000_v2_rule_source_verification.down.sql.

-- ---- 1. Columns on rules ----------------------------------------------------------------------------------------
alter table public.rules
  add column if not exists source_original_url text,
  add column if not exists source_verified_url text,
  add column if not exists source_title text,
  add column if not exists source_document_page integer,
  add column if not exists source_verification text not null default 'not_verified',
  add column if not exists source_link_status text not null default 'not_checked',
  add column if not exists source_verified_at timestamptz,
  add column if not exists source_effective_date date,
  add column if not exists source_version text,
  add column if not exists source_evidence text,
  add column if not exists source_verification_notes text,
  add column if not exists source_advisory_candidate boolean not null default false;

comment on column public.rules.source_original_url is 'The URL originally cited, kept when source_url was corrected (null when never corrected).';
comment on column public.rules.source_verified_url is 'The official URL actually opened that contains the cited material (may differ from source_url, e.g. an official translation). Null when nothing was verified.';
comment on column public.rules.source_title is 'Official document title as printed in the source.';
comment on column public.rules.source_document_page is '1-based PDF page holding the cited clause (null for HTML sources).';
comment on column public.rules.source_verification is 'Source verification state (POLISH_CONTRACTS §6). Independent of review_state and of legal review.';
comment on column public.rules.source_link_status is 'Link status of the originally cited URL at the last check (POLISH_CONTRACTS §6).';
comment on column public.rules.source_verified_at is 'When the source was last verified (see rule_source_verifications for the history).';
comment on column public.rules.source_effective_date is 'Effective date stated by the official source (null when the source states none).';
comment on column public.rules.source_version is 'Version / issue of the official source (e.g. V5, amended 2026-01-07).';
comment on column public.rules.source_evidence is 'What was read: URL, article/page and a short quote, or why it could not be read.';
comment on column public.rules.source_verification_notes is 'Mismatches, omitted exceptions, applicability problems found during verification.';
comment on column public.rules.source_advisory_candidate is 'Proposal only: verified clause judgeable from ad content. Never read by the engine; never activates anything.';

alter table public.rules drop constraint if exists rules_source_verification_check;
alter table public.rules add constraint rules_source_verification_check check (source_verification in (
  'not_verified', 'direct_article_verified', 'official_document_article_unconfirmed', 'official_source_verified',
  'relevant_incomplete', 'source_mismatch', 'source_unavailable', 'manual_review_required', 'outdated_superseded',
  'broken_link', 'internal_system_check'));
alter table public.rules drop constraint if exists rules_source_link_status_check;
alter table public.rules add constraint rules_source_link_status_check check (source_link_status in (
  'ok', 'redirect', 'broken_404', 'forbidden_403', 'gone_410', 'server_error', 'dns_failure', 'timeout', 'bot_blocked',
  'soft_404', 'generic_homepage', 'not_checked'));
alter table public.rules drop constraint if exists rules_source_document_page_check;
alter table public.rules add constraint rules_source_document_page_check check (source_document_page is null or source_document_page between 1 and 5000);
alter table public.rules drop constraint if exists rules_source_urls_http_check;
alter table public.rules add constraint rules_source_urls_http_check check (
  (source_original_url is null or source_original_url ~* '^https?://')
  and (source_verified_url is null or source_verified_url ~* '^https?://'));

-- ---- 2. Append-only verification history ------------------------------------------------------------------------
-- One row per verification event of one rule row. rule_id has no foreign key on purpose: history outlives draft
-- copies and must never be rewritten by a cascade. Reports keep the rule version they used (findings reference the
-- run's rulebook_version_id); this table records how the source of that row was judged and when.
create table if not exists public.rule_source_verifications (
  id bigint generated always as identity primary key,
  rule_id uuid not null,
  rule_code text not null,
  rulebook_version_id uuid,
  recorded_at timestamptz not null default now(),
  recorded_by text not null,
  batch text,
  change_kind text not null check (change_kind in ('source_verification', 'url_correction', 'citation_superseded', 'advisory_withdrawn')),
  verification text not null,
  link_status text,
  legal_review text,
  original_url text,
  verified_url text,
  previous_source_url text,
  source_url text,
  source_title text,
  article_ref text,
  previous_article_ref text,
  document_page integer,
  effective_date date,
  source_version text,
  previous_review_state text,
  review_state text,
  previous_additional_citations jsonb,
  evidence text,
  notes text,
  action text check (action is null or action in ('kept', 'corrected', 'flagged')),
  advisory_eligible boolean
);
create index if not exists rule_source_verifications_rule_idx on public.rule_source_verifications (rule_id, recorded_at desc);
create index if not exists rule_source_verifications_code_idx on public.rule_source_verifications (rule_code, recorded_at desc);
comment on table public.rule_source_verifications is 'Append-only history of rule source verification (REG, D245+). Never updated or deleted.';

create or replace function public.rule_source_verifications_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'code:append_only rule_source_verifications is append-only' using errcode = '42501';
end $$;
revoke all on function public.rule_source_verifications_append_only() from public, anon, authenticated;
drop trigger if exists rule_source_verifications_no_update on public.rule_source_verifications;
create trigger rule_source_verifications_no_update before update or delete on public.rule_source_verifications
  for each row execute function public.rule_source_verifications_append_only();
drop trigger if exists rule_source_verifications_no_truncate on public.rule_source_verifications;
create trigger rule_source_verifications_no_truncate before truncate on public.rule_source_verifications
  for each statement execute function public.rule_source_verifications_append_only();

-- RLS: readable exactly where the rule row is readable (the subquery runs under the rules policies: published and
-- archived rulebook versions for everyone, every version for platform admins). Written only by migrations and the
-- service role; nobody updates or deletes.
alter table public.rule_source_verifications enable row level security;
revoke all on public.rule_source_verifications from public, anon, authenticated;
grant select on public.rule_source_verifications to anon, authenticated;
grant select, insert on public.rule_source_verifications to service_role;
drop policy if exists rule_source_verifications_read on public.rule_source_verifications;
create policy rule_source_verifications_read on public.rule_source_verifications for select to anon, authenticated
  using (exists (select 1 from public.rules r where r.id = rule_source_verifications.rule_id));

-- ---- 3. Admin drafts carry the verification metadata ------------------------------------------------------------
-- create_rulebook_draft copies rule rows column by column: the same function as 20261117020100, plus the
-- verification columns, so a new draft starts from the verified citation instead of silently losing it.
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
    check_kind, deterministic_check, finding_type_on_fail, review_state, legal_reviewed_by, legal_reviewed_at, supersedes_rule_id,
    source_original_url, source_verified_url, source_title, source_document_page, source_verification, source_link_status,
    source_verified_at, source_effective_date, source_version, source_evidence, source_verification_notes, source_advisory_candidate)
  select code, _new, category, title_ar, title_en, description_ar, description_en, source_name, source_name_en,
    source_url, source_date, check_type, default_severity, llm_instructions, applies_to_categories, is_active, legal_status, source_verified,
    pack, regulatory_source_id, article_ref, additional_citations, official_text_ar, summary_ar, summary_en, applicability, content_triggers,
    check_kind, deterministic_check, finding_type_on_fail, review_state, legal_reviewed_by, legal_reviewed_at, id,
    source_original_url, source_verified_url, source_title, source_document_page, source_verification, source_link_status,
    source_verified_at, source_effective_date, source_version, source_evidence, source_verification_notes, source_advisory_candidate
  from public.rules where rulebook_version_id = _src;
  return _new;
end $$;
