-- Rollback of 20261129100000_v2_analysis_outcomes. Drops the C2 columns (their data is lost) and restores the
-- previous rule_checks outcome check. Rows written with the new outcomes are mapped first so the old check holds.
begin;
alter table public.transcripts drop column if exists uncertain_segments;
alter table public.transcripts drop column if exists requires_human_review;
alter table public.analysis_runs drop column if exists fallback_used;
alter table public.analysis_runs drop column if exists provider_trace;
update public.rule_checks set outcome = 'unable_to_verify' where outcome in ('not_evaluated', 'needs_human_review');
alter table public.rule_checks drop constraint if exists rule_checks_outcome_check;
alter table public.rule_checks add constraint rule_checks_outcome_check
  check (outcome in ('passed', 'failed', 'not_applicable', 'unable_to_verify'));
alter table public.findings drop column if exists advisory;
alter table public.findings drop constraint if exists findings_evidence_status_check;
alter table public.findings drop column if exists evidence_status;
commit;
