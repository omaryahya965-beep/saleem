# QA stream notes (quality assurance and security)

**Status:** in progress (2026-11-29, second QA session after the D249 redesign). Isolated stack only (5442x); no paid
AI; screenshots and Playwright output in `D:\saleem-shots\qa2\` (outside the repository; C: is nearly full).
Previous session: checkpoint `d681561` (QA-1 diagnosis, probe/CSP/walk scripts).

Owned: `frontend/e2e/**`, `frontend/playwright*.config.*`, `scripts/e2e-iso.mjs`, `scripts/qa-*.mjs`,
`scripts/check-demo-personas.mjs`, walkthrough scripts, `backend/tests/qa-*.test.ts`, this file.

## 0. How to run (all heavy: hold `.iso/heavy.lock` with owner `QA`, ≥ 1200 MB free commit memory)

- Build for the isolated stack outside C: — `node scripts/isolated-stack.mjs run -- node scripts/perf-build-iso.mjs D:\saleem-shots\qa2\dist-iso`
- Serve it like Vercel (no Vite): `node scripts/qa-serve-dist.mjs D:\saleem-shots\qa2\dist-iso 4181`
- E2E (one worker, output on D:): `E2E_BASE_URL=http://127.0.0.1:4181 node scripts/isolated-stack.mjs run -- node scripts/e2e-iso.mjs`
- Personas: `node scripts/check-demo-personas.mjs http://127.0.0.1:4181`
- Security: `node scripts/isolated-stack.mjs run -- node scripts/qa-security-probe.mjs` (QA_DIST for the bundle scan)
- CSP: `QA_DIST=… node scripts/isolated-stack.mjs run -- node scripts/qa-csp-check.mjs`
- Sweep: `node scripts/isolated-stack.mjs run -- node scripts/qa-sweep.mjs --base http://127.0.0.1:4181`
- Ad-hoc look at a page: `node scripts/isolated-stack.mjs run -- node scripts/qa-probe.mjs [--mock] [--full] <base> <path>…`

_Results below are filled in as runs complete._

## QA-3 session (2026-11-29, after D251; output in `D:\saleem-shots\qa3\`)

Recovered from the killed QA-2 session (raw logs in `D:\saleem-shots\qa2\*.txt`, build of 19:47, before the VIDEO
and PERF commits): personas 10/10 ✓, switching ✗ (click timeout); full e2e 63/66 then the 3 remaining passed
after b648a81; security probe 80/82 (2 FAIL: viewer could change the shared demo account metadata and rename the
shared demo profile); CSP 60 page loads, 0 violations; sweep: visitor `/checks/d000…01` redirected to `/promotions/<demo id>` (by design, see 3).
These are re-run below on a fresh build.

Results (each line written right after its run):
- Build: `perf-build-iso.mjs D:\saleem-shots\qa3\dist-iso` at b91eba5+ (16/16 prerendered), served by
  `qa-serve-dist.mjs … 4183` (4181 is a leftover QA-2 server that this session could not stop).
- **1. Demo personas** (`check-demo-personas.mjs http://127.0.0.1:4183`, login via `demo-open`/`demo-advanced-toggle`/
  `demo-enter-<role>` and `demo-audience-individual`/`demo-enter-individual`): **11/11 ✓** — nine org roles +
  individual (right home, role chip, allowed/forbidden sidebar entries, every sidebar page opens without error
  state/HTTP ≥ 400/page error, demo chip, role in account menu, reload keeps session, sign-out ends it) and
  switching owner → reviewer → individual → owner from the workspace card. Logins 0.9–1.2 s. Screens of this run in `qa2\personas` (default path fixed to `qa3` right after).
- **2. Pricing CTAs** (`scripts/qa-pricing-cta.mjs http://127.0.0.1:4183`, real browser, throw-away `qa-cta-*`
  users on the iso stack): **9/9 ✓** (first run 8/9: my script did not open «advanced» roles for the owner; fixed).
  Free → `/login?demo=individual` (individual panel, entry → creator home). Creator monthly / Pro yearly → `/signup?plan=`
  (plan kept, `entry-plan`) → `/welcome` → `/billing?plan=&interval=` summary → simulated checkout: totals incl. VAT
  67.85 / 1,713.50 SAR, plan becomes «صانع محتوى» / «احترافي», invoice in history. Team / Business →
  `intent=business` sign-up → organisation created on `/welcome` → summary 918.85 / 2,863.50 → checkout → «فريق» /
  «أعمال». Enterprise → `/pricing?audience=business#enterprise`, contract panel in view. Signed in: individual paid
  CTA → `/billing?plan=` summary, free → `/dashboard`, `/login?plan=` and `/signup?plan=` → order summary; demo owner
  Team CTA → summary with the seat block (demo org exceeds 5 seats, correct); individual on a business plan →
  mismatch notice. No HTTP ≥ 400 / page errors. Screens in `qa3\pricing`.
- **3. Rule deep links** (`isolated-stack run -- node scripts/qa-deep-links.mjs http://127.0.0.1:4183`): **14/14 ✓**
  (first run 12/14: the two INT failures were my probe matching a 1-character test-rule title «x»; it now picks an
  INT rule with real text). Direct load of `/rules/AI-01`, `/rules/SA-DRUG-002`, `/rules/SYS-INJECTION` shows exactly
  that rule (code + title, URL unchanged) as visitor, individual, owner, reviewer and external uploader (public
  rules are public, so the external role may open them by URL). Public demo report → rule link
  `/rules/MAW-01?v=…` opens MAW-01; owner's org ad → `/rules/SAMA-ADV-03-9?v=…` opens it. `/rules/INT-MX231IH0`:
  visitor and individual see only the «company rule» notice, its title/instruction in neither the DOM nor any API
  response; owner gets the notice + «open company rules». `NOPE-999`, `sama-adv-01-x`, `'<img src=x>`,
  `a/../../etc` → calm not-found state, no page error.
  Note (by design, not a bug): `/checks/d000…01` (public demo report) redirects to `/promotions/<demo id>?v=1`
  (v2: a check is a version of a promotion); QA-2's sweep flagged it as a redirect.
- **4. E2E** (production build on 4183, `E2E_BASE_URL=… isolated-stack run -- node scripts/e2e-iso.mjs`, 1 worker,
  3 projects): full run **63/66** in 3.9 min; the 3 failures were one test (demo report, all 3 projects): D251 made
  the transcript panel `data-testid=transcript-panel`, **open by default** when it has segments, heading «النص
  المفرّغ من الكلام» / «Transcript of the speech»; the spec looked for the old heading and clicked the summary
  (which would now close it). Spec updated (same intent: open transcript, seek 00:24, slider follows) → **3/3**.
  Suite total **66/66**. (Use `file:line` to select tests: `-g "two words"` loses its quotes through
  `isolated-stack run` → «No tests found».)
- **Historical failures** (final report §30: «compliance log and public verification», «protected pages …; invalid
  share link is explained»; one-minute timeouts, attributed to memory pressure, unproven). Root cause: **the runs used
  the shared Vite dev server (:3200), not the app**. Evidence: (1) a4db06a's message: «Full suite (3 projects,
  dev server, isolated stack): 51 passed, 3 timed out»; (2) QA-2's run1 against :3200 (`D:\saleem-shots\qa2\run1.txt`)
  failed the compliance-log test with `appReady: the app script did not run within 30 s on /checks/d000…02/log`
  and the failed-request attachment shows the dev server's pre-bundled deps aborted mid-load
  (`net::ERR_ABORTED …/node_modules/.vite/deps/@tanstack_react-router.js?v=8dce57e5`, `react_jsx-dev-runtime.js`,
  `/src/lib/prerender.ts`): the page was torn down by a Vite full reload (dependency re-optimisation / HMR while
  other streams edit `frontend/src`), so the app JS never executed — no backend request was even made; (3) the three
  pages need only plain RPC/REST (`compliance_logs`, `verify_compliance_log`, `get_shared_report`, no Edge
  Function), and `get_shared_report('not-a-token')` answers `{valid:false}` at once (security probe); (4) a cold
  `vite optimize` (own cache on D:) pre-bundles `qrcode` (LogPage's only extra dep), so it is not a first-visit
  dependency discovery in today's code; (5) on the static production build both tests pass **30/30**
  (`--repeat-each=5` × 3 projects, 35 s). Not an application bug; never run verdict suites against a dev server.
- **5. Security probe** (`QA_DIST=D:\saleem-shots\qa3\dist-iso isolated-stack run -- node scripts/qa-security-probe.mjs`):
  **82/84 PASS, 0 inconclusive** (2 new probes this session: B cannot run `analyze` on A's ad → 404; a simulated
  upgrade leaves the individual demo a capped, expiring demo workspace). Covered: anon (no non-demo submissions,
  orgs, media listing, ai_usage, subscriptions, INT-* rules; 10 Edge Functions refuse the anon key; `api` needs an
  `slm_` key; unknown demo persona refused); viewer read-only (no self-promotion, invite, ad/promotion/company-rule
  creation, plan change, subscription write, webhook, account deletion, password/email change); owner (no ai_reserve /
  ai_settle / ai_usage write, webhook SSRF guard refuses 10.x, 127.0.0.1, localhost, 169.254.169.254, [::1],
  metadata.google.internal, userinfo, plain http; save_webhook_endpoint refuses private; seat limit blocks Team for
  the 7-member sandbox; individual plan not buyable for an org; Enterprise not self-checkout); two individual demo
  sessions fully isolated (media download/sign/list/overwrite, submissions, promotions, org data of the sandbox, plan
  writes, business plan for personal workspace, other org's plan/subscription); finite allowance; bundle: 151 files,
  no `sk-`, `AIza`, service-role JWT (only the anon JWT), `sb_secret_`, private key, Stripe secret, env assignments;
  no source maps.
  **FAIL ×2 (bug QA3-1, Medium):** a visitor in the shared *viewer* persona (same for every shared org persona) can
  `auth.updateUser({data:{display_name}})` and `update profiles set display_name` on its own row: the name every
  other demo visitor sees in members lists / review history can be defaced until the next re-seed (nothing resets
  it; `demo_reset_subscriptions` only resets plans). Cause: `20261013000000_saleem_schema.sql:37` «own profile
  update» + `20261014020000_product_features.sql:38` column grant include `display_name`, with no sandbox exception;
  `demo-login` (`functions/demo-login/index.ts:64-86`) never restores names. Fix (coordinator/BE): a `before update`
  trigger on `profiles` refusing changes for members of `demo_sandbox_orgs`, or restore the seeded name in
  `demo-login` per session; the UI should hide «edit name» for demo personas.
  INFO (by design, v2_subscriptions §6): an individual demo may simulate checkout to Pro (40 → 120 checks/month);
  bounded by the daily demo AI cap (`DEMO_AI_DAILY_LIMIT=30` on the iso stack) and reset to Creator daily. Note for
  production: the simulated checkout lets any account take paid allowances for free until a payment provider exists.
- **6. CSP** (`QA_DIST=D:\saleem-shots\qa3\dist-iso isolated-stack run -- node scripts/qa-csp-check.mjs 4184`; build
  served like Vercel with the header on every HTML response, `*.supabase.co` mapped to the iso API origin):
  **61 page loads, 0 CSP violations, 0 other console errors**. Covered: public pages in ar + en (home, individuals,
  business, pricing, sample with video playback, rules + `/rules/COM-01`, login, `login?demo=individual`, signup,
  `signup?plan=`, legal, demo report `/checks/d000…01`, log with QR, verify, invalid share); owner via the demo
  login UI (dashboard, promotions, new, queue, rules, roles, features, billing + `?plan=business`, pricing,
  settings, ask, company rules, analytics, audit, demo report); individual (dashboard, new, promotions, archive,
  billing + `?plan=creator`, studio, ask, settings, rules); **new this session: a real video upload through /new**
  (browser frame/audio extraction, storage upload, analysis) and its report with the video played and seeked.
  That test-mode video report shows «يستحق مراجعة قبل النشر» (review) with coverage «مكتمل جزئياً» and the
  test-mode note, never «لا يوجد كلام» (D251 confirmed). Validated header (coordinator: `frontend/vercel.json`,
  `/(.*)` headers; optionally narrow `*.supabase.co` to the project's own host):

  ```
  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-EHgHX/bAyQbxa3aAD+/RWhdqenH8YvGwXcHHeI79Ass=' 'sha256-T7f+i28iYEPEKmrkS4vFqaL+sWYHmIizuNL5glTknwc=' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.supabase.co; media-src 'self' blob: https://*.supabase.co; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://huggingface.co https://*.huggingface.co https://*.hf.co https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  ```
  The two hashes are the inline language-boot script of `index.html`/`spa.html` (LF and CRLF checkouts); any edit
  of that script needs new hashes (the check reports it as a violation).
- **Bugs found while checking 2/6 (sweep still running):**
  - **QA3-2 (Low, FLOW):** the sidebar plan card keeps «0 من 40 فحص هذا الشهر» right after a check is started
    (seen on the CSP upload report; `ai_usage` has the 1 analysis). `features/submissions/NewCheckPage.tsx:468-472`
    invalidates `["usage"]` but not `billingKey(null)` (`["billing","personal"]`, `lib/api/billing.ts:214-222`,
    staleTime 30 s) that `components/layout/PlanCard.tsx:20` reads. Fix: also invalidate `["billing"]` on submit.
  - **QA3-3 (Medium, ENTRY + coordinator):** every new individual demo session sees a contradictory billing page:
    hero «خطتك الحالية: صانع محتوى 59 ر.س» but the Free card is labelled «خطتك الحالية» and Creator offers a
    checkout (`qa3\pricing\signed-in-individual-summary.png`). Cause: `demo-login` `individualSession`
    (`backend/supabase/functions/demo-login/index.ts:~158`) creates the is_demo workspace but no subscription row
    (only the daily `demo_reset_subscriptions` adds one), so `my_subscription` resolves plan «creator» with
    `subscription=null`, and `planChangeKind` (`frontend/src/lib/api/billing.ts:262`) calls a price-0 plan «current»
    whenever no subscription is live. Fix: insert the creator subscription in `individualSession` (as the reset
    does), and/or in `planChangeKind` treat `target.id === sub.plan.id` as current when nothing is live.
- **7. Bug sweep** (`isolated-stack run -- node scripts/qa-sweep.mjs --base http://127.0.0.1:4183`; ar/en × 1440×900 /
  390×844; visitor, individual, owner, reviewer; 39 routes each): **156 page loads, 0 automatic issues** (no page
  error, console error, API ≥ 400, horizontal overflow, endless skeleton, empty main, error state, wrong redirect,
  wrong `dir`, unknown internal link). Full-page screens in `D:\saleem-shots\qa3\sweep\` (the shell's sticky header /
  fixed sidebar appear mid-page in full-page captures: capture artefact, not a bug). Visual review found:
  - **QA3-4 (Medium, FLOW + coordinator seed):** the individual demo's two sample ads («كريم لمى — منشور سناب»,
    «متجر ورد — خصم نهاية الأسبوع») are `queued` text versions never analysed (`backend/scripts/demo-seed.ts:100`,
    copied per session by `demo-login`). Opening one (`/promotions/<id>` or `/checks/<id>`) shows «نفحص إعلانك
    الآن» at 3 % with a running clock, and after 30 s «تعذّر بدء التحليل — لم يبدأ الفحص بعد. تحقق من اتصالك»
    (`sweep\ar-d-individual-_promotions_1402…png`, `ar-m-individual-_checks_c4b2…png`): no analysis was ever
    requested (no `ai_usage`, no run) because the report page never starts one (§6, `CheckPage.tsx:100` renders
    `ProcessingView` for any non-done status; `model.ts:172-179` then calls it a start failure). The home's «افحصه
    الآن» works (analyze 202, finished in place). Fix: a `queued` version with no heartbeat should show «not checked
    yet → check it now» (same action as the home) instead of the progress view and a connection error; or seed the
    samples already analysed.
  - **QA3-5 (Low, REG):** rule reference line on `/rules/<code>` renders in the wrong order and splits «صفحة 3»
    («صفحة · المادة: … الفقرة (أ)» then «3» on the next line at 390 px; `qa3\rule-ref-390.png`).
    `features/rulebook/RuleDetail.tsx:355` puts `dir="auto"` on a `<p>` whose text is all inside `<bdi>`; `dir=auto`
    skips `bdi` content, finds no strong character and resolves to **LTR** in the Arabic page. Fix: drop `dir="auto"`
    there (inherit the page direction).
  - Checked and fine: pricing summary dialogs, login (ar/en, mobile tabs), invalid share, owner home counts (6 ads =
    2+1+0+1+2), org ad page tabs scroll horizontally inside their bar (no page overflow), New Ad 3 steps (en/ar).
- **QA3-6 (Low, FE):** Team page at 390 px: each member row's role select + remove button leave the name and email
  1–2 letters wide («قا…», «م…», `sweep\ar-m-owner-_org_…png`); `features/org/OrgPages.tsx:519-529` (`truncate` in a
  row that never wraps). Fix: stack the role control under the name on small screens.
- **Final E2E** (same build, 1 worker, 3 projects, after all spec changes): **66/66 passed** (53 s; the first full
  run took 3.9 min while other runs warmed the stack). 0 unexplained failures.

### QA-3 summary

| Item | Result |
|---|---|
| 1 Demo personas | 11/11 (9 org roles + individual + in-app switching) |
| 2 Pricing CTAs | 9/9 journeys incl. 4 simulated checkouts |
| 3 Rule deep links | 14/14 |
| 4 E2E | 66/66; historical log/verify/share timeouts: dev-server reload (proof above), 30/30 on the build |
| 5 Security probe | 82/84 (QA3-1) + raw bundle grep: only the anon JWT |
| 6 CSP | 61 loads incl. video upload + report, 0 violations; header above |
| 7 Sweep | 156 loads, 0 automatic issues; QA3-2…QA3-6 from visual review |

| Bug | Sev | Owner | Where | Status |
|---|---|---|---|---|
| QA3-1 visitor can rename a shared demo persona | Medium | BE/coordinator | `20261013000000_saleem_schema.sql:37`, `20261014020000_product_features.sql:38`, `demo-login/index.ts:64-86` | open |
| QA3-2 plan card usage stale after a check | Low | FLOW | `NewCheckPage.tsx:468-472` | open |
| QA3-3 individual demo billing: Creator hero vs Free «current» | Medium | ENTRY + coordinator | `lib/api/billing.ts:262`, `demo-login/index.ts:~158` | open |
| QA3-4 unchecked demo ads show fake progress then «connection» error | Medium | FLOW + coordinator | `reports/CheckPage.tsx:100`, `reports/model.ts:172-179`, `backend/scripts/demo-seed.ts:100` | open |
| QA3-5 rule reference line LTR / «صفحة 3» split | Low | REG | `rulebook/RuleDetail.tsx:355` | open |
| QA3-6 team member names unreadable on phones | Low | FE | `org/OrgPages.tsx:519-529` | open |

Housekeeping: servers I started (4183, and the CSP check's own 4184) are stopped; heavy lock released. Port 4181
is still served by the QA-2 session's `qa-serve-dist.mjs` (PID 18688; stopping it was refused to this session):
the coordinator may stop it. New scripts: `scripts/qa-pricing-cta.mjs`, `scripts/qa-deep-links.mjs`.
