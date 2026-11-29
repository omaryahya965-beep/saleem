# SALEEM: final transformation report

| | |
|---|---|
| Date | 2026-11-29 |
| Branch | `feat/prototype-transformation` (local; **not pushed or deployed**) |
| Base | `master` @ `41cb316` |
| Size | 25 commits, 181 files changed |
| Specification | `docs/transformation/SALEEM_MASTER_PROMPT.txt` |
| Related | `SALEEM_FULL_PROJECT_AUDIT.md` (starting point), `SALEEM_TRANSFORMATION_PROGRESS.md`, `docs/transformation/CONTRACTS.md`, stream notes in `docs/transformation/notes/`, decisions D229–D243 in `docs/DECISIONS.md` |

**Tags.** VERIFIED = run or checked here. PARTIAL = done for part of the scope. NOT DONE = not implemented.
BLOCKED = needs the owner, credentials or production access.

## 1. Executive summary

SALEEM is now a coherent, demonstrable prototype:

- **Public site:** a clear, demo-first website with live, honest regulatory coverage and a pricing page fed by the
  database.
- **AI:** a real provider chain (Gemini → Gemini fallback → OpenAI) with metered, capped and idempotent AI usage.
- **Report integrity:**
  - evidence is checked against the ad;
  - rules the AI skipped are reported as "not evaluated", never as "passed";
  - financial (SAMA/CMA) rules run in a clearly labelled **advisory** mode.
- **Subscriptions:** a working subscription flow with simulated payments.
- **Security:** the audit's critical security defects are fixed without touching the one-click demo.
- **Demo:** all nine organisation roles plus the individual demo still work in one click (VERIFIED).

**What was not done, or not redesigned:**

- The individual and organisation dashboards were **kept**, with fixes. They had already been redesigned at the
  owner's request (D221, D219), so no wholesale redesign was attempted.
- No live AI call was made. The OpenAI fallback is verified only with mocks.
- Production state is unverified: hosted access was denied in this session.

**Verdict: CONDITIONAL GO for an owner-led prototype demonstration** (§35).

## 2. Original project state

See `SALEEM_FULL_PROJECT_AUDIT.md`. The key defects:

| Area | Defect |
|---|---|
| Rulebook | 238 rules shown "in force" while 15 applied; a silent fallback catalogue |
| AI | only Gemini; four duplicate raw clients; unmetered AI paths (try_rule, org Ask, rule drafting, resumes); no evidence check; omitted rules counted as "passed" |
| Security | cross-tenant media read through client-chosen paths; demo persona takeover; viewer create-ad side door; webhook SSRF; account erasure failed after deleting media |
| Product | no pricing or subscriptions |
| UI | several controls with no server effect |

## 3. New product direction

A focused Arabic-first product for two audiences: individuals and creators, and organisations. Its story is "check
before you publish". It shows its regulatory coverage honestly, and it has a demonstrable subscription business model
(D231, D232; `docs/transformation/CONTRACTS.md`).

## 4. Implemented redesign (summary)

| Surface | Status |
|---|---|
| Public website: home, individuals, business, pricing, auth screens in public chrome | **Redesigned** (VERIFIED, 28 screenshots) |
| Three rulebooks (public, individual, organisation) | **Redesigned** (VERIFIED) |
| Subscriptions `/billing` | **New** (VERIFIED in browser) |
| Compliance report outcomes | **Reworked** (not-evaluated / human-review / advisory / evidence) |
| Individual dashboard | **Kept** (owner-approved D221 design) + plan entry in nav |
| Organisation dashboard | **Kept** (role-aware RoleHome) + workspace scoping + organisation title |
| Navigation | **Extended** (plan & usage); structure kept |
| Fix / Studio / Ask UX | **Kept**; backend moved to the provider chain + metering |

## 5. Public website changes

`notes/web.md`, D238.

- Header: Individuals · Business · Pricing · Regulations · Sign in · **Try the demo**.
- Short home page:
  1. demo-first hero;
  2. three steps;
  3. audiences;
  4. live coverage from `authority_coverage()`;
  5. pricing teaser from `plan_catalog()`;
  6. trust;
  7. call to action.
- The deep product sections moved to `/individuals` and `/business`.
- New `/pricing` page.
- Login and sign-up use the public chrome; `?demo=` opens the demo picker; `?plan=` is kept at sign-up.
- The privacy policy names the real processors.
- There are no invented customers, statistics or approvals.

## 6. Individual account changes

- `/billing` ("my plan and usage") with simulated upgrade, downgrade, cancel and history.
- Individual rulebook focused on creator requirements.
- Reports show advisory, evidence and not-evaluated status.
- The dashboard list is scoped to the personal workspace.
- The personal home was kept: the owner chose it on 2026-11-23 (D221).

## 7. Organisation account changes

- The dashboard is titled by the organisation and scoped to the active workspace.
- Role-aware homes were kept: owner governance, reviewer "my reviews", and so on.
- `/billing` for owner/admin, read-only for other members.
- The audit page follows the active workspace for owner, admin, compliance lead and viewer.
- Enabled roles are enforced on the server.
- The organisation rulebook shows sector coverage and company rules; packs are read-only.
- Misleading controls removed: pack switches, "include drafts", the override card.

## 8. Role-specific experiences

VERIFIED with `scripts/check-demo-personas.mjs` on the isolated stack. Each persona gets its own navigation:

| Persona | Navigation |
|---|---|
| owner, admin | full, including plan & usage |
| compliance lead | queue, analytics, audit |
| reviewer | queue, libraries |
| legal | queue, rules |
| creator | new ad, libraries |
| external uploader / reviewer | dashboard and ads only |
| viewer | read-only, including team, roles and audit |

Dashboards were screenshotted for owner, creator, reviewer, legal, viewer, external partner and individual, with no
console errors.

## 9. Navigation changes

- "Plan and usage" (`/billing`) added: personal workspace always; organisation for `manage_settings` roles.
- Route guard and page map updated.
- Public navigation rebuilt (§5).
- The rest of the structure was kept. It already derives from the permission matrix and is covered by tests (D211,
  D219).

## 10. Public rulebook

Discovery-first, at `/rules` when signed out:

- honest coverage per authority: applied (illustrative) / advisory / not yet;
- a status legend;
- search and filters;
- rule details with official reference and verification status.

There are no management controls and no model instructions (D237).

## 11. Individual rulebook

- Creator requirements first: disclosure, Mawthooq licence and contract, AI disclosure, claims, content standards.
- Examples clearly marked as illustrative wording, not regulation text.
- A limitations notice and a "check an ad against these" link.

## 12. Organisation rulebook

- The organisation's sector via `recommend_authorities()`, with its authorities listed first.
- A company-rules entry by role and feature flag.
- Every rule with its status.
- Packs as read-only information.
- A platform-admin review-state dialog, including `advisory`.

## 13. Regulatory engine improvements

- **Canonical status** (`rule_effective_status()` in SQL = `rules/status.ts` = `frontend/src/lib/rules/status.ts`):
  inactive / archived / draft / legal_review / advisory / system / applied / applied_illustrative.
- **Counts re-verified** in the published rulebook: 238 rules = 12 applied (illustrative), 45 advisory, 174 draft or
  legal review, 4 archived, 3 system checks.
- **Advisory selection** for 45 SAMA/CMA rules, by explicit criteria: official `.gov.sa` source, official text or a
  verified mapping, machine-evaluable.
  - Their findings are at most warnings and flagged advisory.
  - **No rule was made "active" and no legal review is claimed.**
- **Tourism, MC e-commerce and GMedia:** no draft qualified (no official text or verified mapping). They stay "not
  activated", and the UI says so.
- The silent fallback catalogue (199 rules) and the invented rule metadata were removed.
- Arabic negation fixed in the deterministic checks.

**Remaining legal work:**

- A qualified reviewer must review the advisory and illustrative rules.
- Record the reviewer's identity (today a free-text field).
- Add article-level citations and effective dates.
- Collect official texts for MT, MC and GMedia.

## 14. Gemini architecture

`SALEEM_AI_ARCHITECTURE.md` §§1–3.

- Gemini adapter on SDK 3.3.0.
- Primary model plus an optional fallback model.
- Safety finishes are final.
- Bounded attempts and deadlines.
- Per-isolate circuit breaker.

## 15. OpenAI fallback

- Responses API with strict JSON schema; Whisper transcription.
- Receives the extracted frames and the transcript, never raw video.
- Configurable through `AI_PROVIDER_CHAIN` and `OPENAI_*`.
- **Tested with mocks only (33 tests). A live check needs `OPENAI_API_KEY` and an approved budget.**

## 16. AI accuracy improvements

- Evidence grounding (`evidence_status`).
- Unverified quotes are downgraded.
- Omitted rules → `not_evaluated`; failed without a finding → `needs_human_review`.
- Uncertain speech is not evidence.
- Article references the rule doesn't cite are stripped from AI text.
- Advisory cap.
- The default-warning cap is restored.

The deterministic eval now runs on the production engine: 29 cases, recall 0.82, precision 1.00. It measures the
regex engine only; there is **no model accuracy figure**.

## 17. Subscription system

Migration `20261129110000_v2_subscriptions`:

- **Tables:** `plans` (extended), `subscriptions`, `billing_events`.
- **RPCs:** `plan_catalog`, `my_subscription`, `simulate_checkout` (VAT 15%, `SLM-SIM-…` invoices),
  `simulate_cancel`, `simulate_resume`, `billing_history`, `plan_allows`.
- **Lifecycle:** 14-day Team trial for new organisations; daily billing job; demo plans reset daily.
- **Frontend:** `/pricing` and `/billing`.
- **Enforcement:** monthly AI allowances through `ai_reserve`; feature gates through `plan_allows`.
- Seats are shown, but **not** enforced on invite.

## 18. Business model

`SALEEM_BUSINESS_MODEL.md`:

| Plan | Price per month (SAR, excl. VAT) |
|---|---|
| Free | 0 |
| Creator | 89 |
| Pro | 229 |
| Team | 1,190 |
| Business | 3,490 |
| Enterprise | by contract |

AI cost assumptions put AI at about 7–27 % of plan price in the worst case. **These are unvalidated assumptions.**

## 19. Performance improvements

`SALEEM_PERFORMANCE_REPORT.md`. Measured on a production build:

| Measure | Before | After |
|---|---|---|
| Demo login API requests (owner) | 22, with 4 duplicates | 18, with 0 duplicates |
| Rulebook navigation (owner) | 22 requests, 259 ms | 12 requests, 144 ms |
| Owner dashboard revisit | 21 requests | 5 requests |
| Individual dashboard revisit | 14 requests | 0 requests |

**Regressions:**

- `/login` JS grew (public chrome and a larger Arabic dictionary).
- Public `/rules` showed a layout shift; it was fixed after the measurement and **not re-measured**.

## 20. Bugs discovered

Beyond the audit:

- `billing.ts` read the plan catalogue through an unbound `rpc` reference, so the pricing cards never loaded.
- The demo seed failed on re-runs under the new persona protection.
- The demo seed never applied the demo plans: the sandbox got a Team trial.
- The approval journey broke once advisory findings needed reviewer responses.
- The isolated-stack reset silently dropped the deterministic test provider unless `ISO_TEST_PROVIDER=1` was set.
- 7 untranslated engine reason codes.
- The e2e mock ignored workspace scoping.
- The organisation dashboard was titled "my checks".

## 21. Bugs fixed

All of the above, plus these audit findings:

| Audit finding | Fix | Where |
|---|---|---|
| Rulebook status | three rulebooks driven by the canonical status | RB |
| Fallback catalogue and invented metadata | removed | RB |
| Org pack switches, "include drafts", override card | removed | RB, D243 |
| Role toggles | enforced on the server | D241 |
| "Company policies checked" message | replaced with an honest section | D240 |
| Scanned PDF and `.docx` upload | no invented text; `.docx` refused | D241 |
| Audit page roles and workspace | fixed | D241 |
| Dashboard scoping | fixed | D241 |
| Diagnostics cross-tenant totals | platform admins only | AI |
| Unmetered AI paths | metered | AI, DB |
| Evidence and omitted rules | grounding and `not_evaluated` | AI |
| Account erasure | transactional | DB |
| Stale generated types | regenerated | DB |
| Login redirect `//host` | rejected | WEB |
| Paid eval scripts on removed APIs | rewritten or removed | D243 |

## 22. Database changes

Six additive migrations, each with a rollback verified on the isolated stack:

| Migration | Contents |
|---|---|
| `20261129100000_v2_analysis_outcomes` | evidence status, advisory flag, new outcomes, provider trace, transcript uncertainty |
| `20261129110000_v2_subscriptions` | §17 |
| `20261129120000_v2_ai_metering` | `ai_reserve`, `ai_settle`, `ai_usage` columns, stale-reservation cron |
| `20261129130000_v2_rule_lifecycle` | advisory state, canonical status, `rulebook_coverage`, metadata fixes |
| `20261129140000_v2_security` | §23 |
| `20261129150000_v2_enabled_roles` | server-side enabled roles |

- pgTAP: **32 files, 284 tests, PASS**.
- The rollbacks restore the base schema, except three check constraints restored as `NOT VALID`.

## 23. Security improvements

D236:

- Media paths enforced on insert and update, with a prefix check before any service-role download.
- Create-ad side door closed.
- Client version delete revoked (drafts go through an RPC).
- Risk-acceptor flag cleared on role change.
- Non-owners cannot demote or remove owners.
- Demo personas protected: password, email, deletion, role and membership.
- Sandbox API keys limited to 24 h.
- Sandbox visitor content purged after 24 h.
- Webhook SSRF guard (DNS re-check, no redirects, no stored bodies) with atomic delivery claiming.
- Transactional account erasure.
- Oracle RPCs check membership; explicit anon revokes.
- `DEMO_IP_SALT` required on hosted projects.
- Login redirect fix.

Each fix has a pgTAP or Vitest test. **None of these add friction to the one-click demo.**

## 24. Demo account preservation

VERIFIED:

- All nine organisation personas and the individual demo log in with one click.
- Identities are unchanged (the seed only re-asserts them, through `demo_unlock_auth`).
- `DEMO_MODE` is untouched.
- No CAPTCHA, MFA or verification was added.
- The demo journey seed works end to end: changes requested, approved, pending.
- Protection is server-side only: visitors cannot take over or break the shared personas.

## 25. Code cleanup

Four duplicate Gemini clients, v1 rate-limit and review modules, obsolete Gemini tests, `gemini-smoke.ts`,
`OverridesCard` and its helpers, the 6,888-line static catalogue, and `gen-rules-data.mjs` were removed. Paid eval
scripts now run on the production engine.

The untyped `supabase as unknown` casts that remain can be removed now that the types are regenerated. Not done.

## 26. Files added

Main additions (full list: `git diff --name-status master..HEAD`):

| Area | Files |
|---|---|
| Backend AI | `_shared/providers/{chain,breaker,ledger,openai,analysis,media,transcript}.ts`, `_shared/usage.ts`, `_shared/pipeline/{grounding,citations}.ts`, `_shared/rules/status.ts`, `_shared/media/paths.ts` |
| Backend security | `_shared/{egress,erasure}.ts` |
| Eval | `backend/eval/live.ts` |
| Database | 6 migrations, 6 rollbacks, pgTAP p17–p21 |
| Backend tests | `ai-chain.test.ts`, `egress.test.ts` |
| Frontend pages | `features/{billing/BillingPage,pricing/PricingPage}.tsx`, `features/landing/{AudiencePages,CoverageSnapshot,HowItWorks,PricingTeaser}.tsx`, `features/rulebook/{PublicRulebook,PersonalRulebook,OrgRulebook,parts,useRulebookData}` |
| Frontend libraries | `lib/rules/{status,coverage}.ts`, `lib/api/billing.ts` |
| Routes | `billing`, `pricing`, `individuals`, `business` |
| i18n | the module mechanism and module files |
| Frontend tests | `pricing`, `rulebook-status`, `auto-retry` |
| Scripts | `vite-iso.mjs`, `e2e-iso.mjs`, `perf-measure.mjs`, `gen-db-types.mjs` |
| Documents | this report, the AI architecture, business model, performance report, demo guide, progress, contracts, notes |

## 27. Files modified

87 files, mainly:

- **Backend:** the six AI functions, `account`, `demo-login`, `webhooks-deliver`, the pipeline and rules modules,
  the demo seed, existing tests.
- **Frontend:** RuleOutcomes, FindingsWorkspace, AuditPage, DashboardPage, OrgRolesConfigCard, InternalRulesCard,
  PublicChrome, Landing/Audiences, AuthPages/DemoRolePicker, navModel/AppSidebar, the router, data/features/libraries
  APIs, generated types, the base i18n files.

## 28. Files removed, and why

| File | Reason |
|---|---|
| `features/rulebook/saudiRulesCatalog.ts` | silent fallback that misrepresented database state |
| `scripts/gen-rules-data.mjs` | generated that file |
| `features/libraries/OverridesCard.tsx` | not rendered anywhere; the engine never applies regulatory overrides |
| `_shared/pipeline/{rate-limit,review}.ts`, `tests/{rate-limit,gemini,gemini-v2}.test.ts` | replaced by the chain, metering and the new tests |
| `backend/eval/gemini-smoke.ts` | used the removed v1 API; `npm run smoke` replaces it |

## 29. Tests executed

All on the isolated stack or locally; no hosted or paid call.

| Command | Result |
|---|---|
| `npm run lint` | VERIFIED |
| `npm --workspace frontend exec tsc -- --noEmit -p .` | VERIFIED |
| frontend vitest (`--maxWorkers=1`) | VERIFIED |
| backend vitest | VERIFIED |
| `deno check --cached-only backend/supabase/functions/*/index.ts` | VERIFIED |
| `node scripts/isolated-stack.mjs test` (pgTAP) | VERIFIED |
| DB integration (`rbac`, `workflows`, `isolation`, `demo-login`) | VERIFIED |
| `npm --workspace backend run eval -- --deterministic-only` | VERIFIED |
| Playwright e2e via `scripts/e2e-iso.mjs` against a dev server on the isolated stack | VERIFIED |
| `scripts/check-demo-personas.mjs` | VERIFIED |
| Browser screenshot reviews: public site, billing journey, dashboards | VERIFIED |
| `scripts/perf-measure.mjs` | VERIFIED |
| Rollback verification script | VERIFIED |

## 30. Test results

| Suite | Result |
|---|---|
| Lint | 0 errors (34 warnings, pre-existing kind) |
| TypeScript | clean |
| Frontend unit | 37 files, **185 passed** |
| Backend unit | 23 files passed, 3 skipped (DB suites); **238 passed**, 31 skipped |
| Deno check | all 12 functions pass |
| pgTAP | **32 files, 284 tests, PASS** |
| DB integration | **31 passed**, 1 skipped |
| Eval (deterministic, production engine) | 29 cases, recall 0.82, precision 1.00, 0 false alarms |
| e2e (3 projects) | **51 passed, 3 failed** |
| Demo roles | 9/9 one-click logins, each with its own navigation |
| Production build | succeeds with `RAYON_NUM_THREADS=2` when about 1.3 GB of commit memory is free; it failed several times on this machine for lack of commit memory (environment, not code) |

The three e2e failures are one-minute timeouts in backend-reading public tests (compliance log/verify, invalid share
link). These tests passed in a lighter single-project run minutes earlier. They are attributed to machine memory
pressure, but the attribution is **not proven**.

## 31. Production compatibility

**Production state: BLOCKED.**

- `supabase migration list --linked` and `gh` were denied in this session. Production migrations, functions and
  secrets are **unverified**.
- What is known: the live Vercel frontend serves `master` (audit, HTTP check). It calls RPCs from migrations that the
  old release plan listed as pending, so production may already be mismatched.
- This branch adds 6 migrations and changes 9 functions. **It must not be deployed without its migrations.** The new
  frontend calls `plan_catalog`, `authority_coverage` (new column), `my_subscription`, `set_enabled_roles` and the new
  finding and outcome columns.

## 32. Deployment plan

Owner-approved steps only:

1. **Verify production (read-only).** Run `npx supabase migration list --linked --workdir backend` and
   `npx supabase functions list --linked`, and list secret names. Compare with the 60 migrations on master plus the 6
   new ones.
2. **Back up** (RELEASE_PLAN.md §1): logical dumps, outside git.
3. **Apply** any missing master migrations, then `20261129100000` … `20261129150000` in order. All are additive. Their
   data steps:
   - advisory rule selection;
   - plan seed;
   - demo subscription reset;
   - the metadata fix.
4. **Secrets:**
   - `GEMINI_API_KEY`, `GEMINI_MODEL`, optional `GEMINI_FALLBACK_MODEL`;
   - optional `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_TRANSCRIPTION_MODEL`;
   - optional `AI_PROVIDER_CHAIN`;
   - `DEMO_MODE`, `DEMO_IP_SALT` (**required** on hosted), `DEMO_AI_DAILY_LIMIT`, `ANALYZE_RATE_LIMIT_PER_HOUR`,
     `AI_HOURLY_LIMIT`;
   - `APP_URL`; email secrets if wanted;
   - Vault entries `project_url` and `cleanup_cron_secret` for cron.
5. **Deploy all 12 Edge Functions.**
6. **Demo seed** on hosted, only if the owner wants the demo refreshed. It puts the sandbox on Business.
7. **Vercel:** preview build → smoke test (public pages, demo login, `/pricing`, `/billing`, one analysis) → promote.
8. **Rollback:** the `rollbacks/*.down.sql` files, newest first, plus the previous Vercel deployment. Data written to
   new tables or columns is lost on rollback.
9. **Post-deployment checks:**
   - nine demo personas (`scripts/check-demo-personas.mjs <url>`);
   - pricing and billing simulated checkout;
   - one analysis per content type;
   - `/admin/metrics` diagnostics (provider configuration);
   - an `ai_usage` row written per job;
   - CSP and headers.

## 33. Remaining blockers

| Blocker | Needs |
|---|---|
| Hosted state unverifiable | owner runs §32 step 1, or allows the read-only commands |
| No live AI verification (Gemini accuracy, OpenAI fallback) | owner-approved keys and budget (`npm run smoke`, `npm run clips`) |
| Legal review of advisory and illustrative rules | a qualified Saudi legal reviewer |
| Dev database (port 3000) lacks the new migrations | owner approval to apply them (back up first); the owner reviews UI there |

## 34. Known limitations

- Dashboards were not redesigned wholesale (§4). The individual dashboard keeps the owner's D221 design.
- Seats are not enforced on invite. There is no overage or top-up. Payments are simulated only.
- The circuit breaker is per isolate.
- The analysis wall-clock may exceed the hosted Edge limit on long videos; resumes are safe.
- No CSP on Vercel. MFA and email confirmation are deferred (prototype scope, spec §22).
- Tourism, MC e-commerce and GMedia drafts are not activated. Coverage for them is "not yet".
- The `/login` JS size regression; `/rules` CLS fix not re-measured.
- The empty `me` i18n module is a placeholder for the individual workspace (unused).
- Three e2e timeouts attributed to memory pressure (§30).
- The machine's commit memory is very low. Long-running sessions crashed four times; background servers had to be
  stopped explicitly.

## 35. Final prototype readiness assessment

| Area | Assessment |
|---|---|
| Owner-led demo of the public site, individual journey, organisation roles and workflow, report integrity, pricing and simulated billing | **Ready**, verified on the isolated stack |
| Real AI in the demo | Ready in code; needs `GEMINI_API_KEY` in the demo environment. Fallback unverified live. |
| Hosted demo | Not ready until §32 is executed with the owner |
| Paying customers or production | **Not ready**: legal review, live AI accuracy measurement, real billing, CSP/MFA and production verification are all missing |

### Verdict: CONDITIONAL GO FOR PROTOTYPE DEMONSTRATION

The conditions:

1. Demonstrate from an environment where the six new migrations are applied (the isolated stack today, or dev/hosted
   after the owner approves §32).
2. Present regulatory coverage as shown (illustrative + advisory), making no accuracy or legal claims.
3. Enable `GEMINI_API_KEY` within the demo's daily cap, or use the pre-analysed sample ads.

**Not commercially production-ready.**
