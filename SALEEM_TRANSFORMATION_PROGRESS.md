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

## Final polish (started 2026-11-29, parallel)

Owner briefs: "Final Prototype Transformation, Regulatory Verification & Live AI Integration" and "Parallel
multi-agent execution" (2026-11-29). D219/D221 superseded (redesign both authenticated experiences). Contract:
[docs/transformation/POLISH_CONTRACTS.md](docs/transformation/POLISH_CONTRACTS.md).

Checkpoints: `7c4eee2` (D244 pending work + D245 iso stack blanks the OpenAI key too), `ee303da` (contract).

| Stream | Scope | Notes | Status |
|---|---|---|---|
| FE | individual + org redesign, role homes, nav, public site review, Fix/Studio/Ask UX, rendered review | `notes/fe.md` | running (wave 1) |
| REG | non-financial rule verification, link-check script, source-verification schema + data migrations, deep links, rulebooks, verification report | `notes/reg.md`, `regsrc/general.json` | running (wave 1) |
| REG-FIN | SAMA/CMA/SAMA-advisory rule sources (~101 rules) | `notes/reg-fin.md`, `regsrc/financial.json` | **done** (31eff11, 4f11f68, f4ed1ad): 101/101 article-level, 86 corrected, 15 flagged; 9 advisory rules leave the tier (D246) |
| AI | model verification, chain audit, failover speed, grounding, mocked tests, budget-capped live harness | `notes/ai.md` | **done** (dce39dd, a8e5b2f, 7f3fbe1, ba2e106): 16/16 mandatory cases verified (15 live, 1 injected-deterministic), 27 requests, US$0.173; 220 single-file vitest pass; deno check pass (D248). Pending: end-to-end `analyze` with real AI on the iso stack (coordinator) |
| BE | seat limits (concurrency-safe), entitlement audit, lifecycle, pricing/billing presentation | `notes/be.md` | **done** (7098ced, 46857ca, 068fecd; integrated 10648b7): seats enforced + concurrency-safe, entitlement audit, 4 /billing bugs fixed; pgTAP 34 files / 286 PASS (D247) |
| QA | 3 failed e2e tests, security/isolation checks, CSP, bug discovery (analysis, reports, Fix/Studio/Ask, workflows) | `notes/qa.md` | running (wave 1) |
| PERF | bundle, i18n, prefetch, login/switching, rulebook, CLS; before/after | `notes/perf.md` | running (started after AI finished; edits only non-FE files, proposes patches for FE/REG files) |
| Coordinator | contract, iso stack, production read-only checks (done: `notes/prod.md`), integration, final reports | this file | running |

Owner decisions (2026-11-29): live AI budget **US$5** (relayed to AI); dev server (3000) and dev stack stopped to
free memory (`supabase stop` with backup; restart with `npm run db:start` and `npm run dev`). Isolated stack reset
to all migrations and demo-seeded; review preview on `http://localhost:3200`.

Environment at start: C: 158 MB free (moved unused Playwright browser revisions to `D:\relocated-from-C\`, now
~1.1 GB free); free commit memory 0.7–1.1 GB with the owner's dev server (3000) and dev stack up. Heavy operations
go through the `.iso/heavy.lock` mutex with a 1.5 GB free-commit gate.

Secrets: `OPENAI_API_KEY` added to the git-ignored `backend/supabase/functions/.env` (not tracked; verified with
`git check-ignore`). The owner pasted the key in chat: rotate it after the live tests.


### Redesign pass (owner UI/UX override, D249) — started after the second session crash

Streams (fresh agents; previous FE/REG/QA/PERF agents were cut off by session crashes, their committed work kept):

| Stream | Scope | Notes | Status |
|---|---|---|---|
| FE | app shell (both account types) + organisation account, role homes, team/review/approval flows | `notes/fe.md` | running |
| CREATOR | individual account: dashboard, history, Studio, Fix, Ask, settings | `notes/creator.md` | running |
| FLOW | New Ad flow + results page | `notes/flow.md` | running |
| ENTRY | login, pricing (59 SAR creator, new ladder, CTA routing), billing, migration `20261130150000` | `notes/entry.md` | running |
| REG | source-verification migrations `20261130100000`/`130000`, deep links, verification report, Rules page redesign | `notes/reg.md` | running |
| QA, PERF | paused (checkpoints `d681561`, `7b94e96`) | | resume after the redesign |


**Integration checkpoint after the third session crash (cause: free commit memory reached 65 MB with two 1.6 GB Vite
dev servers + five agents; the coordinator restarted its own 3200 server and now runs at most two agents):**
REG test patch, seed applies verified sources, creator settings page, FindingsWorkspace removed (`4a0a8eb`); demo
seed seat-order fix (`d686d7c`); types regenerated. Isolated stack reset from scratch: 70 migrations + seed + demo
seed OK. Gate: tsc clean; lint 0 errors (42 warnings); frontend 45 files / 250 pass; backend + DB integration 31 files
/ 400 pass, 2 skipped; pgTAP 36 files / 288 PASS; deno 12/12; deterministic eval 29 cases, recall 0.82, precision
1.00; build OK. Next: QA + PERF agents (e2e, personas, security, CSP, measurements), coordinator browser review, final
reports.


**After the fourth/fifth crashes (D250):** PERF done (`f66d970`…`2a5d73a`, proposals applied in `efb4b82`). QA was killed
twice before writing results (checkpoints `d681561`, notes). Owner's urgent video transcription bug (D251): **fixed and live-verified** by VIDEO (`notes/video.md`, cumulative AI
spend US$0.2135 of US$5). QA running alone (third attempt). Remaining after VIDEO: QA (e2e, 10 demo accounts, CTA routing, deep links,
security, CSP), clean demo re-seed, final reports.


**FINAL (2026-11-29): all streams done.** Final report: `SALEEM_FINAL_POLISH_REPORT.md` (verdict CONDITIONAL GO for
prototype demonstration). QA (third run) passed 11/11 personas, 9/9 CTAs, 14/14 deep links, e2e 66/66, CSP 0
violations; the coordinator fixed QA3-1…6 (D252), added the CSP, re-ran the gate (tsc, lint 0 errors, frontend 265,
backend 429, pgTAP 294, deno 12/12, build, e2e 66/66, security probe 84/84) and re-seeded the demo cleanly. Live AI
spend US$0.2135 of US$5. Nothing pushed or deployed. Owner actions: report §27.

Crash recovery: `git log`, this table, the notes files, `POLISH_CONTRACTS.md` §9, `OWNER_REDESIGN_OVERRIDE.md`.

## Current task (previous transformation)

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
