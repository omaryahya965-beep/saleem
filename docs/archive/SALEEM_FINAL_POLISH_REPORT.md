# SALEEM: final polish report

| | |
|---|---|
| Date | 2026-11-29 |
| Branch | `feat/prototype-transformation` (local; **not pushed, not merged, not deployed**) |
| Scope | the owner's final-polish brief, the parallel-execution override, the UI/UX redesign override (`docs/transformation/OWNER_REDESIGN_OVERRIDE.md`) and the urgent video bug (`docs/transformation/VIDEO_BUG_BRIEF.md`) |
| Size | 106 commits since the previous final report (`b26351f`), 236 files changed; 132 commits ahead of `master` |
| Related | `SALEEM_REGULATORY_SOURCE_VERIFICATION.md`, `SALEEM_LIVE_AI_VERIFICATION.md`, `SALEEM_AI_ARCHITECTURE.md`, `SALEEM_BUSINESS_MODEL.md`, `SALEEM_PERFORMANCE_REPORT.md`, `SALEEM_INVESTOR_DEMO_GUIDE.md`, `SALEEM_TRANSFORMATION_PROGRESS.md`, decisions D245–D252, stream notes in `docs/transformation/notes/` |

Tags: **VERIFIED** = executed and checked in this work. **LIVE** = real provider calls. **NOT DONE**, **BLOCKED**.

## 1. Executive summary

- **Redesigned** (real redesigns, not restyling): the app shell for both account types, the individual (creator)
  account, the organisation account with role homes for all nine roles, the New Ad flow, the results page, the
  authenticated Rules page, the login page and the pricing page (Creator now 59 SAR). VERIFIED in the browser.
- **Regulatory sources:** all **238** rules received an explicit source-verification outcome; **38** unique URLs were
  link-checked; **191** rules verified at article level; **106** displayed links corrected or made precise; **0**
  broken links; **4** unresolved; **9** advisory rules withdrawn where the official text does not support automated
  checking (D246). No rule was activated.
- **AI:** Gemini → Gemini alternative → OpenAI is real and **LIVE VERIFIED** (16 mandatory cases + 5 feature
  checks + 13 video cases + one end-to-end upload), **US$0.2135 of the owner's US$5** spent.
- **Urgent video bug fixed:** a video with Arabic speech is now transcribed and its spoken claims are evaluated
  (LIVE VERIFIED); "no speech" is shown only with evidence.
- **Quality:** every automated gate is green (§23), including e2e 66/66, 11/11 demo accounts and a security probe
  84/84. The three historical e2e failures have a proven root cause (the dev server, not the app).
- **Not done / blocked:** production is not updated (owner approval needed, §26–§27); legal review of the rules is
  still pending; the machine's memory limits crashed the session five times (work was recovered each time).

**Verdict: CONDITIONAL GO FOR PROTOTYPE DEMONSTRATION** (§29).

## 2. Individual redesign

Owner override §4. Stream CREATOR (`docs/transformation/notes/creator.md`).

- **Home:** one primary action («افحص إعلانك قبل أن تنشره»), the loop check → understand → fix → re-check, one
  "next step" computed from real state (fix the ad that needs fixes, follow a running check, start or retry a
  check in place), up to five ads with status and real counts, a plain plan card (checks used, renewal), Studio
  drafts only when they exist, a door to Ask. Removed: the explainer box, statistics, duplicated allowances.
- **History, SALEEM Fix, AI Studio, Ask SALEEM, settings** redesigned around the same loop (Studio: step progress with
  revisitable steps and a sticky action bar; Fix opens from the result; settings in a creator page).
- No enterprise concepts (roles, governance, audit) in the creator experience. Mobile: bottom bar with a raised
  "check an ad" action.

## 3. Organisation redesign

Stream FE (`docs/transformation/notes/fe.md`).

- **Role homes for all nine roles:** greeting and role chip with what the role does; the role's kinds of work as
  counters that filter; a prioritised "needs your attention" list; pipeline by stage (server counts); open cases per
  member; plan, seats and checks for owner/admin. Makers see their pipeline; reviewers and legal their queue; external
  reviewer a read-only explanation.
- **Team:** one primary action (invite), **seats "x / y" from the plan with invite disabled when full**, members by
  role, search, confirm before removing. **Settings:** one sectioned page. **Review queue:** a work inbox sorted by
  urgency (overdue, nearest deadline, oldest) with inline assignment.
- Every governance and permission feature kept; data scoped to the active organisation.

## 4. Public website improvements

The public site had already been redesigned (D238); this pass kept working sections and changed the entry points:
the login page (§6 of the override) and the pricing page (§7–§8) were redesigned by stream ENTRY. No invented logos,
endorsements, testimonials, revenue or accuracy claims. The pricing page states that prices are proposed and
payments simulated.

## 5. Navigation improvements

- New app shell for both account types (full-height sidebar with a workspace card, creator vs business identity,
  plan card, back link, queue badge; mobile bottom bar with a raised primary action).
- Role-specific navigation derived from the permission matrix (unit-tested; verified for every persona, §22).
- Workspace and demo-account switching: the stuck-switch bug is fixed (§18) and a switch now resets the cache once.
- Rules page in the sidebar for both account types; stable deep links (§10).

## 6. Rulebook improvements

Owner override §1. Stream REG.

- One search-first explorer for the public, individual and organisation contexts (one data source): search,
  practical categories with counts, a plain status switch (applied / advisory / informational / archived), light
  cards with authority, code and status, "show 30 more".
- Rule detail as a side panel (desktop) or its own screen (mobile) at `/rules/$code`, with previous/next, copy
  link, plain-language status, "in short", and the official reference with article, page and verification state.
- Removed in their old form: «المتطلبات الشائعة لصنّاع المحتوى» and «ما يطبّقه سَليم في فحصك».
- Organisation view: sector and its authorities as filter chips, company rules entry and status; administration out
  of the default view.

## 7. Regulatory source verification

Full inventory: `SALEEM_REGULATORY_SOURCE_VERIFICATION.md` (one row per rule). Data:
`docs/transformation/regsrc/{financial,general}.json`. Reusable checker: `scripts/check-regulatory-sources.mjs`
(deduplicated, bounded and polite, SSRF-safe, records redirects, soft-404 and homepage heuristics, never modifies
data).

| Measure | Count |
|---|---|
| Rules inspected | 238 (financial 101, general 137) |
| Unique URLs link-checked | 38 |
| Working / after redirect / browser-only TLS chain | 23 / 3 / 5 |
| Broken (404, 410, DNS, soft 404) | 0 |
| Generic homepages / bot-blocked / 403 / timeout | 3 / 1 / 1 / 2 |
| Rules with an incorrect, unusable or outdated citation | 80 |
| Rules whose link was corrected or made precise | 106 |
| Verified at article level | 191 |
| Official source verified, article not confirmed | 24 |
| Partly supported | 16 |
| Unresolved | 4 |
| Internal SALEEM checks | 3 |
| Flagged for legal review (wording, scope, exceptions) | 35 |
| Advisory-eligible (proposal) | 66 (36 in the advisory tier, 30 proposals not applied) |
| Must stay inactive until legal review | 157 |

Schema: migrations `20261130100000` (source-verification columns + append-only history; source verification is
separate from legal approval and activation) and `20261130130000` (data, generated from the JSON inventories;
original URLs kept).

## 8. Broken regulatory links corrected

No link was strictly broken. The real problems were worse than 404s because they looked fine:

- **SAMA advertising rules** (33 rules): the `sama.gov.sa` PDF returns HTTP 200 with a WAF block page (bot-blocked,
  not proven broken); replaced by the SAMA Rulebook pages that carry the same official text.
- **CMA** (37 rules): the cited PDF works but is the **superseded** 2025-09-01 text; replaced by the version amended
  on 2026-01-07 linked from CMA's own regulations page; page numbers updated.
- **SAMA advertising regulation** (31 rules): link narrowed from the whole document to the articles section.
- **Generic homepages** replaced with document-level links where an official document was actually read.

## 9. Incorrect legal references corrected or flagged

- **Outdated:** the extra citation to the 2013 finance-companies implementing regulation (not in force) is marked
  superseded; in the current regulation, advertising is Article 90.
- **Flagged, not rewritten** (for a qualified reviewer): SAMA-ADV-03-5 and 03-8 add a requirement the text does not
  contain; SAMA-ADV-05-3 reverses an exception; SA-BANK-015 adds a qualifier; CMA-CMI-35-RETAIL omits an exception;
  CMA Annex 5-1 scope (items 6–19) not modelled; creator content controls with no binding instrument found; SDAIA AI
  principles are guidance, not law.
- **Advisory tier tightened (D246):** SA-BANK-022, SAMA-ADV-05-2, SAMA-ADV-05-8, SAMA-ADV-09, SAMA-ADV-10,
  SAMA-ADV-13, CMA-CMI-35-RETAIL, SA-CMA-008, SA-CMA-015 left the advisory tier (they need consent records, rights
  data, recipient data or outside facts). 36 remain advisory.
- **Coverage gap noted, not invented:** CMA Article 33(g) (robo-adviser performance record) has no rule.
- Duplicates recorded (SA-BANK-* vs SAMA-ADV-*, SA-CMA-* vs CMA-CMI-*).

## 10. Internal rule deep-link verification

`/rules/$code` opens the exact rule directly by URL in every context; report findings link to the rule at the
version the report used (`?v=`). QA: **14/14 pass** (direct loads as visitor, individual, owner, reviewer and
external uploader; links from public and organisation reports; private INT-* company rules not exposed publicly;
unknown and malformed codes handled calmly).

## 11. Gemini configuration

Primary `gemini-3.6-flash` (local env; code default `gemini-3.8-flash`, same price), alternative
`gemini-3.1-flash-lite`. IDs confirmed on 2026-11-29 against official docs and the free model-list endpoint.
**Gemini 3.x Flash prices double on 2027-01-01.** During the video work Gemini 3.6 Flash was overloaded or out of
quota all evening and the chain fell back correctly.

## 12. OpenAI integration

Real adapter (Responses API, strict JSON schema; images with `detail: "high"`; no `temperature` for reasoning
models), default `gpt-6.2-sol`, transcription `whisper-1`. OpenAI never receives raw video: it gets the extracted
frames and the transcript (Whisper reads WAV/MP4/WebM). **Whisper is deprecated and shuts down 2027-02-26**; it is the
only OpenAI model that returns segment timestamps (owner decision needed, §27). The key lives only in the
git-ignored `backend/supabase/functions/.env`; the isolated stack blanks it unless `ISO_ALLOW_REAL_AI=1`.

## 13. Live AI verification

`SALEEM_LIVE_AI_VERIFICATION.md`. Owner-approved cap US$5, enforced by one budget-controlled script
(`npm --workspace backend run eval:live`) that counts earlier spend.

- 16 mandatory cases: 15 **LIVE VERIFIED**, 1 (both providers down) **DETERMINISTIC VERIFIED** with injected failures
  (clearly labelled). 5 feature checks (Ask, Fix, Studio, rule drafting, try-rule) LIVE VERIFIED.
- 13 video/transcription cases (clear speech, Saudi dialect, music, two speakers, quiet speech, music only, silence,
  no audio track, corrupted media, injected fallbacks, MOV, MP4) and one end-to-end upload through the deployed
  `analyze` function with real keys: LIVE VERIFIED.
- **Total consumption: US$0.2135** (US$0.173 first run, US$0.0405 video work). Ledger cost matched provider-reported
  usage exactly. No measured accuracy figure is claimed from these few synthetic cases.

## 14. Automatic provider fallback

Gemini → Gemini alternative → OpenAI → graceful error, for every AI feature (analysis of text, image, video, PDF;
transcription; Ask; Fix; Studio; rule drafting; rule testing; diagnostics). Permanent errors (invalid key, model not
found, quota) skip at once; safety refusals are never retried elsewhere; each attempt's timeout keeps 25 s for every
untried link. Observed live: a real 503 from Flash-Lite handled; Gemini overloaded → Whisper in the end-to-end
video run. Injected 429/503 are labelled as injected.

## 15. AI reliability improvements

- **Atomic analysis claim + 15 s heartbeat:** double clicks, second tabs and resumes cannot start a second paid
  worker; a fallback never consumes a second allowance; every real attempt is recorded with its cost (unknown →
  null, never 0).
- **Grounding:** quotes found only in the model's own OCR are `model_visual` or `unverified`, never `verified`; a
  model "missing disclosure" claim contradicted by SALEEM's own check becomes a warning for human review (found live).
- **Transcription (D251):** explicit states; the browser's audio is checked on the server with a fallback to the
  original file; empty or unreliable answers go to the next provider; "no speech" only with evidence; unassessed
  speech makes speech-dependent rules `unable_to_verify` and coverage partial, never `ready`; test mode says so.

## 16. Subscription improvements

`SALEEM_BUSINESS_MODEL.md`. Payments remain **simulated** (no card fields, no gateway, no charges).

- **New ladder (owner: Creator 59 SAR):** Free 0 · Creator **59** · Pro 149 · Team 799 · Business 2,490 SAR/month
  (excl. 15 % VAT; yearly = 10 months) · Enterprise by contract. Prices are proposals, not validated with customers.
- **Pricing page redesigned:** individual / business switch, monthly / yearly toggle, who each plan is for, only
  enforced differentiators, a short comparison, FAQ.
- **CTA behaviour (mandatory):** Free → `/login?demo=individual`; paid → sign-up keeping the plan → order summary →
  simulated checkout (signed in: straight to the order summary); Enterprise → contract panel. QA: **9/9 journeys**.
- **Seat limits enforced on the server** and safe under concurrency (advisory lock; two simultaneous invitations
  for the last seat: the second is refused); downgrades below team size blocked.
- **Entitlement audit:** "priority processing" removed (no queue exists); features every plan has moved to "every
  plan includes"; SLA and dedicated rule packs "by contract".
- Bugs fixed in `/billing`: interval switches, scheduled-downgrade undo, coded error messages; the individual demo
  session now starts with its live Creator subscription (QA3-3).

## 17. Performance measurements

`SALEEM_PERFORMANCE_REPORT.md`. Localhost only (production build on the isolated stack); milliseconds indicative
because the machine was heavily loaded.

| | Before | After |
|---|---|---|
| Entry chunk + static imports (gzip) | 252 KB | 217 KB |
| JS files per public page | 55–70 | 30–36 |
| App mounted on `/`, `/pricing`, `/login`, `/rules` | 457, 434, 444, 489 ms | 295, 266, 270, 288 ms |
| `/login` until the one-click demo is clickable | 1,117 ms | 340 ms |
| Account switch owner ↔ individual | **stuck in 6/6 runs** | 359–434 ms, 0 stuck |
| Ads list API calls (owner) | 7 (3 duplicates) | 4 (0 duplicates) |
| Opening a report (individual) | 12 calls | 8 calls |
| CLS on `/`, `/rules`, `/login`, `/pricing` | ≤ 0.015 | ≤ 0.014 |

Plus (applied after the measurement, `efb4b82`): one cache reset per demo switch, reference data kept across
workspace switches, New Ad reads 1 query instead of 5, the rulebook payload about a third smaller. Hosted
performance is not measured.

## 18. Bugs discovered

Beyond the brief's list (all fixed, §19):

1. **Urgent:** videos with Arabic speech reported «لا يوجد كلام في المقطع» (test transcriber's empty answer read as
   "no speech", reused forever; real-AI path could also turn empty answers or a wrong browser probe into "no speech").
2. Account switching stuck on skeletons (React Query `clear()` cancelled in-flight queries).
3. Visitors could rename the shared demo personas for everyone (QA3-1).
4. Individual demo billing contradictory (no subscription row) (QA3-3).
5. A never-started check showed a running clock, then a false connection error (QA3-4).
6. Plan usage not refreshed after a check (QA3-2); rule reference rendered left-to-right in Arabic (QA3-5); team
   names crushed on phones (QA3-6); org seat/usage counters reversed in Arabic.
7. Demo seed failed on a fresh database once seat limits existed (6th invite refused).
8. The isolated stack's pgTAP run silently dropped the test AI provider; the isolated stack did not blank the OpenAI
   key (unapproved paid calls possible in automated runs).
9. Individuals were shown the organisation-style settings page.
10. The 4 `/billing` bugs and the misleading "priority processing" claim (BE).
11. The three historical e2e "failures": the shared Vite dev server reloading mid-test, not the app (30/30 on a
    static build).

## 19. Bugs fixed

All of §18, with tests. Key commits: video `86658a8`…`f554db8`; account switch `d810e68`; personas `ccb6461`;
demo billing `dd26221`; QA3-2/4/5/6 `6ad04aa`; counters `0f4d422`; seed `d686d7c`; isolated stack `7c4eee2`,
`5e5262c`; settings `4a0a8eb`; billing `46857ca`.

## 20. Database changes

Five additive migrations in this pass, each with a rollback and pgTAP:

| Migration | Contents |
|---|---|
| `20261130100000_v2_rule_source_verification` | source-verification columns, append-only history (p22) |
| `20261130110000_v2_seat_limits` | seat triggers under an advisory lock, partner-link limits, plan gates (p23, p24) |
| `20261130130000_v2_rule_source_data` | verified sources for all rules, D246 advisory withdrawals |
| `20261130150000_v2_price_ladder` | new prices (p25) |
| `20261130170000_v2_demo_persona_profile` | shared personas keep name, licence, platforms, auth metadata (p26) |

The isolated stack was rebuilt from scratch with all 71 migrations + seed + demo seed. No production change.

## 21. Security improvements

- Shared demo personas cannot be renamed or altered by visitors (profile and auth metadata).
- **Content-Security-Policy** added to `frontend/vercel.json`, validated by QA on a production build: 61 page loads
  (public pages, demo login, dashboards, billing, rules, a report with video playback, a real upload), **0
  violations**. The two script hashes are the inline language-boot script (LF and CRLF); editing it needs new hashes.
- Seat limits enforced on the server, concurrency-safe.
- Paid provider keys blanked in the isolated stack; no secret patterns in the 151 built files; no source maps.
- Security probe **84/84** (cross-user and cross-org isolation, persona integrity, viewer read-only, AI caps,
  subscription integrity, webhook SSRF guard, INT-* rules not public, bundle secrets).

## 22. Demo account verification

All preserved: nine organisation personas + the individual demo, identities, one-click login, `DEMO_MODE`; no MFA,
CAPTCHA or verification added. **11/11 VERIFIED** (QA and re-run by the coordinator after the persona fix): each
persona logs in with one click, lands on its home with its role chip, sees exactly its navigation, keeps the session
on reload, signs out; in-app switching owner → reviewer → individual → owner works. The demo sandbox was re-seeded
cleanly at the end (4 ads, the approval journey).

## 23. Test results

Final run on the integrated code (2026-11-29, isolated stack, single worker):

| Suite | Result |
|---|---|
| TypeScript (frontend) | clean |
| Lint | 0 errors (44 warnings, fast-refresh kind) |
| Frontend unit | 46 files, **265 passed** |
| Backend unit + DB integration (rbac, workflows, isolation, demo-login, AI, video) | 32 files, **429 passed**, 2 skipped |
| pgTAP | 37 files, **294 PASS** |
| Deno check | 12/12 functions |
| Deterministic eval | 29 cases, recall 0.82, precision 1.00, 0 false alarms (regex engine only) |
| Production build | OK (16/16 prerendered routes) |
| E2E (static build, 3 projects) | **66 passed, 0 failed** |
| Demo accounts | 11/11 |
| Pricing CTA journeys | 9/9 |
| Rule deep links | 14/14 |
| Security probe | 84/84 |
| CSP | 61 page loads, 0 violations |
| Visual sweep | 156 page loads (ar/en, desktop/mobile), 0 automatic issues |

There are no unexplained failures.

## 24. Screenshot locations

Outside the repository (C: is nearly full):

- `D:\saleem-shots\review\`: coordinator review of the redesign (login, pricing, rules, deep link, creator home and
  mobile, New Ad, org home, queue, team, billing, results page).
- `D:\saleem-shots\qa3\`: QA sweep, CTA journeys, deep links, CSP upload report.
- `D:\saleem-shots\video\`: video fixtures and the end-to-end reports (real-AI transcript and test-mode report).
- `D:\saleem-shots\redesign\`: stream screenshots. `D:\saleem-shots\final\dist-iso`: the tested production build.

## 25. Local preview URLs

Preview: **http://localhost:3200** (latest code on the isolated stack, all migrations, clean demo seed; **test mode:
no AI calls, findings from SALEEM's deterministic checks, video speech not transcribed and labelled as such**). Full
table: `SALEEM_INVESTOR_DEMO_GUIDE.md`, "Local review guide".

| Screen | URL |
|---|---|
| Home / Individuals / Business | http://localhost:3200/ · /individuals · /business |
| Pricing | http://localhost:3200/pricing · /pricing?audience=business |
| Login | http://localhost:3200/login |
| Individual demo | http://localhost:3200/login?demo=individual |
| Company demo (9 roles) | http://localhost:3200/login?demo=organization |
| Rules / a specific rule | http://localhost:3200/rules · /rules/MAW-01 · /rules/SAMA-ADV-01 |
| New Ad (signed in) | http://localhost:3200/new |
| Sample report | http://localhost:3200/sample |
| Billing (signed in) | http://localhost:3200/billing |

Real-AI mode for the preview: `node scripts/isolated-stack.mjs stop` then
`ISO_ALLOW_REAL_AI=1 node scripts/isolated-stack.mjs start` (costs a few cents per check, bounded by the demo daily
cap); back to test mode with `stop` + `ISO_TEST_PROVIDER=1 … start`.

## 26. Production verification

Read-only checks (`docs/transformation/notes/prod.md`): GitHub default branch `master` (`41cb316`, pushed
2026-11-24); Vercel production deployment ≈ 2026-11-24 (`master`); Supabase production has 48 migrations
(through `20261120110000`) and 11 functions.

**Not on production: 23 migrations** (12 from `master` itself: `20261121100000` … `20261124100000`; 6 from the
transformation: `20261129100000` … `20261129150000`; 5 from this pass: `20261130100000`, `110000`, `130000`,
`150000`, `170000`). The live `master` frontend already calls objects from the 12 missing `master` migrations, so
some production features are probably broken today. The `studio` function is not deployed. **`DEMO_IP_SALT` is not
set**: deploying this branch without it breaks the hosted demo login.

**Deployment plan (owner approval required for every step):**

1. Back up production (logical dump, outside git).
2. Apply the 23 migrations in order (all additive; data steps: advisory selection, plan seed and price ladder, demo
   subscription reset, rule source data, metadata fix).
3. Secrets: set `DEMO_IP_SALT` (required), `APP_URL`; `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`;
   optional `OPENAI_API_KEY` (new, rotated key), `OPENAI_MODEL`, `OPENAI_TRANSCRIPTION_MODEL`, `AI_PROVIDER_CHAIN`,
   `DEMO_AI_DAILY_LIMIT`, `ANALYZE_RATE_LIMIT_PER_HOUR`, `AI_HOURLY_LIMIT`; Vault `project_url`, `cleanup_cron_secret`.
   Legacy unused names (`LLM_*`, `TRANSCRIPTION_*`, `VIDEO_PROVIDER`) can be removed afterwards.
4. Deploy all 12 Edge Functions (including `studio`).
5. Demo seed on hosted (only if the owner wants it refreshed; puts the sandbox on Business).
6. Vercel preview build (the CSP is in `frontend/vercel.json`) → smoke test → promote.
7. Rollback: `backend/supabase/rollbacks/*.down.sql` newest first, plus the previous Vercel deployment. Data written to
   new tables or columns is lost on rollback.
8. Acceptance after deployment: nine personas + individual (`scripts/check-demo-personas.mjs <url>`), pricing CTAs,
   simulated checkout, one analysis per content type including a video with speech, rule deep links, CSP console
   check, an `ai_usage` row per job.

## 27. Required owner actions

1. **Rotate the OpenAI key** (it was pasted in chat), then update the git-ignored `backend/supabase/functions/.env`.
2. **Approve or decline the deployment** (§26), and set `DEMO_IP_SALT` on hosted before any deploy.
3. **Legal review** by a qualified Saudi reviewer: the 36 advisory and 12 illustrative applied rules, the 35 flagged
   wording/scope issues, the 4 unresolved sources.
4. **Speech fallback decision** before Whisper shuts down on 2027-02-26; budget for Gemini's price doubling on
   2027-01-01.
5. **Machine:** run `set-pagefile-admin.ps1` as administrator and reboot (moves the page file off the full C: drive;
   the cause of the repeated crashes). Your dev stack is stopped: restart with `npm run db:start` and `npm run dev`
   (the dev database does not yet have the new migrations; apply them only after a backup).

## 28. Remaining limitations

- Not legally reviewed; advisory findings are labelled advisory; no accuracy figure is claimed for the AI.
- Prices are unvalidated proposals; payments are simulated.
- A MOV over 8 MiB that the browser cannot decode cannot be transcribed by any provider (reported as
  `provider_failed`); a forged WAV with different speech is still trusted.
- In test mode, images and text still show the deterministic engine's "passed" for model rules (under a test-mode
  banner).
- Hosted performance is unmeasured; the circuit breaker is per isolate; long videos may exceed the hosted Edge limit
  (resumes are safe).
- Lint has 44 warnings (fast-refresh exports). The results page still has two similar disclaimer lines and the
  reviewer checklist shows rule codes (cosmetic).
- The individual demo's sample ads are not pre-analysed: the visitor runs the first check (one AI call within the
  daily cap when real AI is on).

## 29. Final acceptance checklist

| Requirement | Status |
|---|---|
| Individual experience redesigned | VERIFIED |
| Organisation experience redesigned, role interfaces reviewed | VERIFIED |
| Public website clear; login and pricing redesigned; CTA behaviour by plan type | VERIFIED |
| Navigation simple and fast | VERIFIED |
| All demo accounts preserved and tested | VERIFIED (11/11) |
| Three rulebooks functional, direct URLs | VERIFIED |
| Every rule has a source-verification outcome | VERIFIED (238/238) |
| External links checked; incorrect links corrected or flagged | VERIFIED (38 URLs; 106 corrected; 35 flagged) |
| Internal rule links open the correct rule | VERIFIED (14/14) |
| Regulatory status honest | VERIFIED |
| Gemini primary, OpenAI fallback implemented and live-tested | LIVE VERIFIED |
| Automatic fallback verified | LIVE VERIFIED (real overload) + injected cases labelled |
| AI errors handled gracefully; usage and spending controlled | VERIFIED (US$0.2135 of US$5) |
| Evidence grounding; citations within verified coverage | VERIFIED |
| Video speech transcribed and evaluated; no false "no speech" | LIVE VERIFIED |
| Subscriptions work; team seats enforced; payments simulated | VERIFIED |
| High-priority bugs fixed | VERIFIED |
| Navigation, login and account switching optimised | VERIFIED (localhost) |
| Previous unexplained test failures investigated | VERIFIED (root cause: dev server) |
| Local preview operational | VERIFIED (http://localhost:3200) |
| Final documentation complete | VERIFIED |
| Production updated | **BLOCKED** (owner approval) |
| Legal approval | **NOT DONE** (needs a qualified reviewer) |

### Verdict: CONDITIONAL GO FOR PROTOTYPE DEMONSTRATION

Conditions:

1. Demonstrate from the isolated stack (as prepared) or from production only after the owner-approved deployment
   of §26, with `DEMO_IP_SALT` set.
2. Present regulatory coverage as shown (applied illustrative, advisory, informational), with no legal or accuracy
   claims.
3. For a live AI demonstration, switch the stack to real-AI mode (a few cents per check, capped daily) with a
   rotated OpenAI key.

**Not legally or commercially production-ready:** legal review, customer validation of prices, real billing and a
production deployment are still required.
