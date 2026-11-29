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
