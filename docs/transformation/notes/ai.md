# AI stream notes (wave 1)

Status: IN PROGRESS. This file is updated as work lands; the final version replaces this line.

## Done so far
- Shared provider architecture in `backend/supabase/functions/_shared/providers/`: `types.ts` (contracts), `chain.ts`
  (failover), `breaker.ts`, `ledger.ts` (consumption), `gemini.ts`, `openai.ts`, `transcript.ts`, `media.ts`,
  `analysis.ts` (provider-neutral v2 analysis), `deterministic.ts` (test engine), `index.ts` (env → chain).
- `_shared/usage.ts` (C1 reserve/settle), `_shared/media/paths.ts` (C5), `_shared/rules/status.ts` (C3),
  `_shared/pipeline/grounding.ts` + `citations.ts` (C2 evidence, citation integrity), evaluate.ts outcomes.
- analyze migrated (engine, metering, path check, C2 columns). Aligned with DB migrations
  `20261129100000_v2_analysis_outcomes.sql`, `20261129120000_v2_ai_metering.sql`, `20261129130000_v2_rule_lifecycle.sql`.

- ask, fix, studio, internal-rules-draft, diagnostics migrated to the chain + metering (checkpoint c7deca1+).

## Remaining
deno check all, tests (new suites + update old), eval cases/scripts, .env.example, final notes.
