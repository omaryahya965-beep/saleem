# Progress

Last update: 2026-12-24. Both rounds done; waiting for the owner's review and push.

| Phase | State |
|---|---|
| 1 Discovery, inventory, coverage matrix | done |
| 2 Isolated environment (`saleem_iso`) | done |
| 3 Baseline measurement | done |
| 4 Functional tests in real browsers | done, except the items under "Not tested" in [QA_COVERAGE_MATRIX](QA_COVERAGE_MATRIX.md) |
| 5–7 Frontend, data loading, dashboards | done |
| 8–9 Backend and database | done, migration ready but not applied to production |
| 10 Vercel | done locally; needs the deployment for proof |
| 11–12 Smoothness, responsive, accessibility | done |
| 13 AI features | reviewed with the local provider only |
| 14 Regression tests | done |
| 15 Targets | measured; misses explained in [PERFORMANCE_AFTER](PERFORMANCE_AFTER.md) |
| 16–17 Iteration, independent review, final regression | done |
| 18 Build and migration readiness | done |
| 19 Smoke suite for after the deployment | done, run read-only against the live site |

## Second round

| Part | State |
|---|---|
| 1 Region strategy | done, no migration; [REGION_STRATEGY](REGION_STRATEGY.md) |
| 2 Sign-in under 1.5 s | done |
| 3 Regressions of the first round | removed |
| 4 Blocking when opening the rulebook and the information tab | done |
| 5 The 11 remaining issues and the 2 skipped tests | each reviewed; [REMAINING_ISSUES](REMAINING_ISSUES.md) |
| 6 Prerendering on Vercel | proven in the build image, failures visible |
| 7 Demo at an event | recommendation only; [DEMO_EVENT_READINESS](DEMO_EVENT_READINESS.md) |
| 8 Independent review, full regression, three-way measurement | done |

## Next

1. Owner: review, commit, push, smoke suite, migration.
2. Then the items in [REMAINING_ISSUES](REMAINING_ISSUES.md), starting with real speed measured from Saudi Arabia.
