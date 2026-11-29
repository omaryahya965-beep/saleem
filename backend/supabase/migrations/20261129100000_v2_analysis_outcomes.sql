-- Transformation C2 (D229–): analysis outcome columns. Additive only: new nullable/defaulted columns and a widened
-- check. The AI stream writes them; the reports wave reads them. Rollback: rollbacks/20261129100000_….down.sql.

-- Evidence grounding of a finding (see docs/transformation/CONTRACTS.md C2):
--   verified       the quote was found in caption/post/transcript/OCR/PDF text (timestamps inside the media)
--   unverified     the quote was not found: the finding is downgraded (violation → warning, needs human review)
--   model_visual   a visual observation tied to an attached frame (the model's interpretation, shown as such)
--   not_applicable deterministic finding, document request, …
alter table public.findings add column if not exists evidence_status text null;
alter table public.findings drop constraint if exists findings_evidence_status_check;
alter table public.findings add constraint findings_evidence_status_check
  check (evidence_status in ('verified', 'unverified', 'model_visual', 'not_applicable'));
-- Findings of rules in the `advisory` lifecycle state (C3): technically evaluable, not legally reviewed. Capped at
-- warning by the engine and labelled in every report.
alter table public.findings add column if not exists advisory boolean not null default false;

-- A rule that was not evaluated must never read as passed.
alter table public.rule_checks drop constraint if exists rule_checks_outcome_check;
alter table public.rule_checks add constraint rule_checks_outcome_check
  check (outcome in ('passed', 'failed', 'not_applicable', 'unable_to_verify', 'not_evaluated', 'needs_human_review'));

-- Provider transparency per run: [{provider, model, ok, failure, duration_ms}] and whether a fallback answered.
alter table public.analysis_runs add column if not exists provider_trace jsonb null;
alter table public.analysis_runs add column if not exists fallback_used boolean not null default false;

-- Transcription confidence: an uncertain transcript is flagged for a human instead of being trusted silently.
alter table public.transcripts add column if not exists requires_human_review boolean not null default false;
alter table public.transcripts add column if not exists uncertain_segments int null;
