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
| 2 Core reliability (AI chain, OpenAI fallback, metering, evidence, security) | wave 1: in progress |
| 3 Product transformation (public site, rulebooks, workspaces, reports) | wave 1 (rulebooks, public site), then wave 2 |
| 4 Business model (subscriptions, pricing, simulated billing) | wave 1 (DB + pricing page), then wave 2 (account pages) |
| 5 Regulatory improvement (lifecycle, advisory tier, coverage) | wave 1 (DB + engine + rulebook) |
| 6 Performance and cleanup | pending |
| 7 Final QA | pending |
| 8 Release preparation and documents | pending |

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

- 2026-11-29: the session crashed (Windows uv_spawn error during subagent Bash). Per the owner: **no subagents**; the
  work continues sequentially in the main agent, with a checkpoint commit after each task.
- **Done:**
  - AI stream: `0ed0c2c`, see notes/ai.md;
  - DB stream: `e40763f`, see notes/db.md;
  - backend 22 files / 235 tests, pgTAP 31 / 283, DB integration 31 passed.
- **Done since:**
  - RB rulebooks (3c88546);
  - WEB public site and pricing (eb0cc3e, 1abc1bd);
  - /billing subscriptions with simulated checkout (1f94196);
  - report outcomes and advisory/evidence badges, error codes, server-enforced enabled roles, upload honesty, audit page and dashboard scoping (d234c92).
- **Next:**
  - 9-role demo check;
  - role-aware dashboards review;
  - performance pass (caching, duplicate requests) and after-measurement;
  - cleanup (paid eval scripts on the v1 API, OverridesCard, untyped casts);
  - full gate + e2e;
  - documents (AI architecture, business model, performance, final report, investor guide, DECISIONS D229–D241).
- **Isolated stack:** always use  with start/reset (sync rewrites the functions env); seed
  with  after a reset.

## Known blockers

- Hosted state is unverifiable from this session (see above).
- No OpenAI or Gemini paid calls without owner approval. The OpenAI fallback is tested with mocks; a live check
  needs `OPENAI_API_KEY` and a bounded budget.
- The owner reviews on port 3000 (dev DB). New migrations reach the dev DB only with explicit approval (with a
  backup first).

## Test status

See each stream's notes. The full gate is re-run by the coordinator at each integration point.
