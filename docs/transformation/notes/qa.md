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
shared demo profile); CSP 60 page loads, 0 violations; sweep: visitor `/checks/d000…01` redirected to an org ad.
These are re-run below on a fresh build.

Results (each line written right after its run):
- Build: `perf-build-iso.mjs D:\saleem-shots\qa3\dist-iso` at b91eba5+ (16/16 prerendered), served by
  `qa-serve-dist.mjs … 4183` (4181 is a leftover QA-2 server that this session could not stop).
- **1. Demo personas** (`check-demo-personas.mjs http://127.0.0.1:4183`, login via `demo-open`/`demo-advanced-toggle`/
  `demo-enter-<role>` and `demo-audience-individual`/`demo-enter-individual`): **11/11 ✓** — nine org roles +
  individual (right home, role chip, allowed/forbidden sidebar entries, every sidebar page opens without error
  state/HTTP ≥ 400/page error, demo chip, role in account menu, reload keeps session, sign-out ends it) and
  switching owner → reviewer → individual → owner from the workspace card. Logins 0.9–1.2 s. Screens in `qa3\personas`.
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
