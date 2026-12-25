# Round 4 progress (resume point)

Branch `performance/saleem-ai-processing` (from `ddbe56a`), released through one pull request to `master`.
Rules: no provider/model change, no quota change, no paid AI call without the owner's approval.

## Environment
- Isolated stack only: `ISO_TEST_PROVIDER=1 node scripts/isolated-stack.mjs start|reset`, then
  `DEMO_ANALYZE=1 node scripts/isolated-stack.mjs run -- npx tsx backend/scripts/demo-seed.ts`. Never the dev stack "saleem".
- Benchmark: `backend/bench/README.md`. At most two processes at a time.
- Raw results: `.iso/bench/results/` (ignored by git, on this computer only).

## Status (2026-12-25)
| Step | State |
|---|---|
| Phase 0: Round 3 timed checks and report | done |
| Architecture, baseline, implementation, benchmark, reliability cases | done |
| Real-AI benchmark | done, $0.74 of $5 ([REAL_AI_RESULTS.md](REAL_AI_RESULTS.md)) |
| Upload recovery, sign-in warm-up, 45 s limit for the fallback model | done |
| Independent review | done, also of the last fixes |
| Final regression | [REGRESSION_RESULTS.md](REGRESSION_RESULTS.md) |
| Release | [DEPLOYMENT_CHECKLIST.md](DEPLOYMENT_CHECKLIST.md); results stay local in `qa/production/` |

Open: compact answer format on the main model, provider changes of 2027 ([PROVIDER_COMPATIBILITY.md](PROVIDER_COMPATIBILITY.md)).
