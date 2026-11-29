# SALEEM transformation: progress

| | |
|---|---|
| Spec | [docs/transformation/SALEEM_MASTER_PROMPT.txt](docs/transformation/SALEEM_MASTER_PROMPT.txt) (verbatim owner spec). Re-read the relevant section before each phase. |
| Contracts | [docs/transformation/CONTRACTS.md](docs/transformation/CONTRACTS.md) |
| Stream notes | `docs/transformation/notes/<stream>.md` |
| Branch | `feat/prototype-transformation` (local only, from `master` @ `41cb316`). Nothing pushed. |

## Resume checklist (after a context reset)

1. Run `git log --oneline master..HEAD` and `git status`. The commits are the checkpoints.
2. Read this file's "Current task" and the stream notes.
3. Re-read the spec section for the current phase.
4. If needed, start the isolated stack: `ISO_TEST_PROVIDER=1 node scripts/isolated-stack.mjs start`, then
   `node scripts/isolated-stack.mjs run -- npm run demo:seed`.
5. Frontend against the isolated stack: `node scripts/isolated-stack.mjs run -- node scripts/vite-iso.mjs 3200`.
6. **Never** use the dev stack (5432x), the hosted project, `git push`, or paid AI calls.

## Phases

| Phase | Status |
|---|---|
| 0 Baseline and preservation | **done** (see below) |
| 1 Product and UX direction | **done**: contracts and design direction in CONTRACTS.md (D229–D232) |
| 2 Core reliability (AI chain, OpenAI fallback, metering, evidence, security) | **done** |
| 3 Product transformation (public site, rulebooks, workspaces, reports) | **done** (dashboards kept + fixed; see final report §4) |
| 4 Business model (subscriptions, pricing, simulated billing) | **done** |
| 5 Regulatory improvement (lifecycle, advisory tier, coverage) | **done** (legal review pending) |
| 6 Performance and cleanup | **done** |
| 7 Final QA | **done** (e2e 51/54; see report §30) |
| 8 Release preparation and documents | **done** |

## Phase 0: baseline (2026-11-29)

**Checkpoints:**

| Commit | Content |
|---|---|
| `10a8702` | The previously uncommitted D227/D228 work plus the audit report |
| `05c9c54` | i18n modules, spec copy, vite-iso launcher |

**Baseline checks (`master` + D227/D228):**

- lint: 0 errors
- tsc: clean
- frontend tests: 170 passed
- backend tests: 281 passed, 31 skipped (DB suites)
- deno check: all 12 functions
- build: passes
- pgTAP on the isolated stack: 27 files / 279 checks PASS

**Production read-only check: BLOCKED.**

- `npx supabase migration list --linked` was denied by the session's permission settings.
- `gh run list` was denied earlier.
- What *is* verified: the live Vercel frontend serves a build of `master` (chunk graph identical, checked by HTTP GET
  on 2026-11-29).
- **Owner action:** run `npx supabase migration list --linked --workdir backend` and
  `npx supabase functions list --linked`, or allow these commands for the session.

**Environment limits:**

- 15.6 GB RAM with about 1–2 GB free (Docker VM 5.4 GB). At most three parallel agents, with targeted tests only.
- The owner's dev stack containers are running and untouched.

## Waves

**Wave 1** (running in parallel, file ownership per CONTRACTS.md):

| Stream | Scope |
|---|---|
| AI | provider chain (Gemini → Gemini alt → OpenAI), all AI call sites consolidated, metering integration (C1), evidence grounding, omitted rules → not_evaluated, transcription uncertainty, Arabic negation, advisory engine tier (C3), diagnostics scope |
| DB | C1 RPCs, C2 columns, C3 lifecycle + advisory selection + coverage RPC, C4 subscriptions + simulated billing, C5 security, regenerated types, pgTAP |
| RB | the three rulebook experiences, status mirror (C6), removal of the silent fallback catalogue and invented metadata |

**Wave 1b:** WEB (public website, pricing, auth/demo screens), when memory allows.

**Wave 2:**

- workspace navigation;
- individual and organisation dashboards (role-aware) and workspace scoping fixes;
- subscription pages;
- reports and analysis flow (C2 outcomes);
- Fix / Studio / Ask UX;
- org rule-pack switches and role toggles: wire them or remove the misleading controls.

**Wave 3:** performance (before/after), cleanup, full QA (all 9 demo roles in a browser), documents.

## Current task

**All phases complete (2026-11-29).** Final report: SALEEM_FINAL_TRANSFORMATION_REPORT.md (verdict: CONDITIONAL GO
for an owner-led prototype demonstration).

Documents:

- SALEEM_AI_ARCHITECTURE.md
- SALEEM_BUSINESS_MODEL.md
- SALEEM_PERFORMANCE_REPORT.md
- SALEEM_INVESTOR_DEMO_GUIDE.md
- docs/DECISIONS.md D229–D243

Next steps are owner actions (report §32–§33). Nothing is pushed or deployed.

**Environment notes:**

- Free commit memory on this machine is often below 1.5 GB. Run builds with `RAYON_NUM_THREADS=2`, run vitest with
  `--maxWorkers=1`, and stop every dev or preview server you start (orphans survive session crashes).
- Always use `ISO_TEST_PROVIDER=1` with isolated-stack start or reset.
- Seed with `DEMO_ANALYZE=1` after a reset.

## Known blockers

- Hosted state is unverifiable from this session (see above).
- No OpenAI or Gemini paid calls without owner approval. The OpenAI fallback is tested with mocks; a live check
  needs `OPENAI_API_KEY` and a bounded budget.
- The owner reviews on port 3000 (dev DB). New migrations reach the dev DB only with explicit approval (with a
  backup first).

## Test status

See each stream's notes. The full gate is re-run by the coordinator at each integration point.
