# SALEEM: production deployment report

| | |
|---|---|
| Date | 2026-11-29 / 30 (owner-authorised release) |
| Final status | **DEPLOYED: backend, database, Edge Functions and frontend live at https://saleem-app.vercel.app**; see §12 for the open item |
| GitHub | `omaryahya965-beep/saleem` (public), production branch `master` |
| Final production commit | `5fb2718` (on top of the release squash `77a6fe2`) "feat: launch SALEEM v2 with redesigned experiences, AI integration and regulatory compliance improvements" (squash of PR #3, 137 branch commits; tree identical to the tested branch head `5625683`) |
| Previous production commit | `41cb316` |
| Supabase project | `oxspzxtxvtwswdjqfful` (production; the project the existing frontend already used) |
| Vercel | project `saleem`; production deployment `dpl_HcR2z9R75HzQUjRcnx7wcfRx6SzW` (`saleem-5kjox5n6k-…`), previous `dpl_3ReFvt8yYN2ydZQDWrPeRz5KBzqa` |
| Production URL | https://saleem-app.vercel.app |

## 1. Sequence followed

1. Read-only verification of GitHub, Vercel (Git-connected: `master` deploys production), Supabase (migrations,
   functions, secret names and fingerprints, Vault, cron) and production data.
2. **Backup** before any change (§2).
3. **Rehearsal** of all pending migrations on a copy of production (§3).
4. Secrets (§5) → migrations (§3) → Edge Functions (§4) → Vault → demo seed (§7): the backend was complete and
   compatible before any frontend change.
5. GitHub: secret scan of every commit (the repository is public), push, PR #3, CI (§9), squash merge.
6. Vercel built production from `master`; acceptance tests on the live site (§8–§11).

## 2. Backup and recovery

- `D:\saleem-backups\prod-2026-11-29-pre-release\` (outside git): `roles.sql`, `schema.sql` (480 KB), `data.sql`
  (899 KB, 96 tables including `auth.users`, identities and all public data), storage listing of the `media`
  bucket (objects are not touched by any migration; buckets `media`, `evidence` unchanged).
- **Backup verified usable**: restored into a fresh database built from the same 48 migrations (§3): row counts
  matched production exactly (14 users, 2 organisations, 26 ads, 28 submissions, 86 findings, 250 rules).
- Recorded before changes: Git `41cb316`, Vercel `dpl_3ReFvt8yYN2ydZQDWrPeRz5KBzqa`, 48 migrations, 11 functions,
  secret names.

## 3. Database migrations

| | Count |
|---|---|
| Before | 48 (latest `20261120110000`) |
| Applied | **23** (12 from earlier `master`, 6 transformation, 5 final polish), in order, one transaction each |
| After | **71 / 71** (latest `20261130170000`); zero unexplained missing migrations |

- **Schema drift check:** production's schema dump and a fresh 48-migration schema were identical (6,055 lines,
  0 differences).
- **Rehearsal:** the production data copy took all 23 migrations without an error; data preserved; price ladder,
  source verification (191 rules at article level), sandbox on Business with 20 seats verified.
- **Production:** `supabase db push` (dry run first: exactly the same 23 files, no seed, no role changes); every
  migration applied; nothing marked as applied by hand; no `migration repair`. Post-check: all row counts unchanged,
  plans 0 / 59 / 149 / 799 / 2,490 / contract, rule source-verification states identical to the rehearsal.

## 4. Edge Functions

All **12** deployed (server-side bundling): `analyze`, `ask`, `fix`, `studio` (new), `internal-rules-draft`,
`diagnostics`, `demo-login`, `account`, `api`, `cleanup-media`, `webhooks-deliver`, `review-notify`. JWT verification
unchanged from the previous production configuration (`api`, `cleanup-media`, `demo-login`, `webhooks-deliver`
public by design; all others require a user JWT).

Deployment issue found and fixed: `ask`, `fix`, `internal-rules-draft` and `studio` failed to bundle on the hosted
builder (bare `@google/genai` import without a per-function import map, which the local runtime did not need). Fixed
in the repository (`1fb12d0`) and redeployed.

## 5. Environment configuration (no values)

| Secret | Status |
|---|---|
| `DEMO_IP_SALT` | **set** (new, 256-bit random; it was missing and the new demo login requires it) |
| `APP_URL` | set to `https://saleem-app.vercel.app` |
| `DEMO_MODE` | kept (`true`) |
| `GEMINI_API_KEY` | kept: fingerprint identical to the key verified in live tests |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL` | `gemini-3.6-flash` (was `gemini-3.5-flash`) / `gemini-3.1-flash-lite` |
| `AI_PROVIDER_CHAIN` | `gemini,openai` |
| `OPENAI_API_KEY` | **kept the existing production key** (different from the key pasted in chat; the local key was not rotated, so it was **not** installed) |
| `OPENAI_MODEL` / `OPENAI_TRANSCRIPTION_MODEL` | `gpt-6.2-sol` / `whisper-1` |
| `DEMO_AI_DAILY_LIMIT` / `ANALYZE_RATE_LIMIT_PER_HOUR` / `AI_HOURLY_LIMIT` | 40 / 30 / 30 (spending protection) |
| Vault `project_url` | **added** (was missing: the media-cleanup and webhook cron jobs could not reach the functions) |
| Vault `cleanup_cron_secret` | present |
| Legacy, unused by the code | `LLM_MODEL`, `LLM_PROVIDER`, `LLM_REASONING_EFFORT`, `TRANSCRIPTION_MODEL`, `TRANSCRIPTION_PROVIDER`, `VIDEO_PROVIDER` (left in place; can be removed) |

Vercel variables unchanged (`VITE_SUPABASE_URL` → the production project, verified in the built bundle;
`VITE_SUPABASE_PUBLISHABLE_KEY`; `VITE_DEMO_MODE`). No service-role key in the frontend.

## 6. AI verification on production

- **Gemini: LIVE VERIFIED on production.** The demo seed's four analyses ran through the deployed `analyze`
  function on real Gemini (`gemini-3.1-flash-lite` answered: the primary model was overloaded), US$0.0227, recorded in
  `ai_usage`.
- **OpenAI:** the production key is configured and ran 19 real analyses on production until 2026-11-17; it was not
  re-verified during this release (see §12). The OpenAI path itself is LIVE VERIFIED locally
  (`SALEEM_LIVE_AI_VERIFICATION.md`).
- Smoke tests on the live site: §10.
- **Cumulative live AI spend:** see §10 (all paid verification counted against the owner's US$5).

## 7. Demo accounts

- The nine organisation personas already existed on production; the individual demo template did not (personal
  workspaces arrived with the missing migrations). The demo seed ran on production **without `--reset`** (nothing
  deleted): it kept the existing sandbox organisation, re-asserted the nine personas, created the individual
  template, and analysed the sandbox ads with real AI. Real users and their data were not touched (5 real users before
  and after).
- **Acceptance on https://saleem-app.vercel.app/login: 10/10 + switching** (§8).

## 8. Demo account verification (live site)

| Account | Result | Navigation |
|---|---|---|
| Owner | ✓ one-click login, home, demo chip, role in account menu, reload keeps session, sign-out | new, dashboard, ads, reviews, rules, company rules, claims, disclaimers, products, ask, analytics, audit, team, roles, settings, billing |
| Admin | ✓ | same as owner |
| Compliance lead | ✓ | dashboard, ads, reviews, rules, company rules, claims, disclaimers, products, ask, analytics, audit |
| Reviewer | ✓ | dashboard, ads, reviews, rules, claims, disclaimers, products, ask |
| Legal | ✓ | dashboard, ads, reviews, rules, ask |
| Marketer (creator) | ✓ | new, dashboard, ads, rules, claims, disclaimers, products, ask |
| External uploader | ✓ | dashboard, ads |
| External reviewer | ✓ | dashboard, ads |
| Viewer | ✓ | dashboard, ads, rules, company rules, claims, disclaimers, products, ask, analytics, audit, team, roles |
| Individual demo | ✓ | new, dashboard, ads, studio, ask, rules, billing, settings |
| Switching owner → reviewer → individual → owner | ✓ | |

No registration, password, verification, MFA, CAPTCHA or payment is needed. Login took 5–16 s on the hosted
project (the first call wakes the functions).

## 9. GitHub and CI

- Secret scan of every pushed commit: 0 hits (OpenAI, Gemini, Supabase secret and JWT patterns, private keys);
  no environment files, no binaries; the repository is public.
- PR #3, CI: lint, typecheck, unit tests, build, Deno check **passed**; Playwright e2e first **failed** (30 tests:
  CI runs without a backend and the offline mocks lacked the rulebook, plan and coverage data after the static
  catalogue was removed). Fixed with an offline public-catalogue fixture (`5625683`); then **all checks passed**
  (e2e AR + EN, desktop + mobile).
- **Squash merge** into `master` (`77a6fe2`), no force push, `master` history not rewritten; the merged tree is
  identical to the tested branch head.

## 10. Production smoke tests

Browser run on the live site as the individual demo (synthetic media; `D:saleem-shotsprodprod-smoke.json`):

| Check | Result |
|---|---|
| Text ad | analysed in 28 s; «يحتاج تعديلاً قبل النشر»: 1 violation, 2 warnings, 3 rule links |
| SALEEM Fix | opens from the result with the issues |
| Image ad | 28 s; 1 violation, 2 warnings |
| Video with Arabic speech | 58 s; **real transcript, 7 timed segments** («هلا والله يا جماعه… هذا الشاي ينحف وتنزلين خمس كيلو في اسبوع…»); 4 findings; no test-mode banner |
| Ask SALEEM | answer with cited rules (MAW-01, MAW-04, …) |
| Console errors | 0 |

Providers: every call answered by `gemini-3.1-flash-lite`. **`gemini-3.6-flash` and `gemini-3.5-flash` return
`insufficient_quota` for this key and `gemini-3.8-flash` was overloaded** (direct probe); the chain skips the
primary in 0–270 ms. Cost of the smoke run US$0.018. **Cumulative live AI spend: US$0.254 of the owner's US$5.**

## 10a. Account entry performance (owner request, 2026-11-30)

Measured on the live site (fresh browser per run, Playwright, from the owner's network; medians of 3–5 runs):

| | Individual before → after | Organisation role before → after |
|---|---|---|
| Click feedback | 72–97 ms → 46–62 ms | 55–81 ms → 35–51 ms |
| `demo-login` function | 7.9 s (p95 11.7) → **1.3 s** (p95 1.5) | 2.8 s (p95 3.5) → **0.93 s** (p95 1.07) |
| Shell visible | 8.4 s → **1.8 s** | 3.3 s → **1.3 s** |
| Dashboard content | 9.2 s (p95 13.6) → **2.6 s** (p95 2.7) | 4.2 s (p95 4.8) → **2.2 s** (p95 2.2) |
| API requests / duplicates | 15 / 0 → 15 / 0 | 9–11 / 0 → 9–11 / 0 |
| Full account check (login page → dashboard, all 10 accounts) | 5–16 s → **3.4–4.9 s** | |

- **Bottleneck:** the `demo-login` function (75–85 % of the wait). The production database is in
  **ap-southeast-2 (Sydney)**; the function ran near the visitor, so each of its sequential database calls crossed
  the world (~350 ms each); the individual demo also purged expired sessions inline and made ~26 sequential calls.
- **Fixes (`5e972f3`):** independent checks in parallel; bulk copies; purge and session logging after the
  response; the function pinned to the database region (`VITE_SUPABASE_FUNCTIONS_REGION=ap-southeast-2` on Vercel).
  A follow-up (`5fb2718`) allows the `x-region` header in CORS: without it browsers refused the pinned call
  (demo login failed for about 20 minutes on 2026-11-30 until the fix; all 10 accounts re-verified afterwards).
- **Remaining limit:** every browser request to the Sydney database still costs ~350 ms (auth exchange, then two
  waves of dashboard data), so the shell needs ~1.3 s and content ~2.2 s. Reaching the < 1 s shell target needs the
  project in a region closer to Saudi users (a new project and a data migration: owner decision).

## 11. Regulatory, subscription and security checks on production

- Rules: 250 rows; 191 article-verified, 24 official source, 16 partial, 4 manual review, 3 internal checks,
  12 not verified (older rule rows); corrected official URLs with history; advisory tier as decided (D246); nothing
  activated.
- Plans: Free 0 · Creator 59 · Pro 149 · Team 799 · Business 2,490 SAR/month · Enterprise by contract (database,
  `plan_catalog` RPC); payments simulated.
- Security headers on the live site: `Content-Security-Policy` (validated policy), `X-Frame-Options: DENY`,
  `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.

## 12. Open items and blockers

- **Gemini quota (owner):** the Flash models are out of quota on this key; production runs on Flash-Lite. Raise the
  quota / billing tier in Google AI Studio.
- **Region (owner decision):** moving the Supabase project closer to Saudi users would cut every request.
- **OpenAI key rotation (owner):** the key pasted in chat is still the local one; it was not deployed. Production
  keeps its earlier OpenAI key (worked until at least 2026-11-17). To finish: create a new key, put it in the
  git-ignored `backend/supabase/functions/.env`, then set it on production (`supabase secrets set`).
- Legacy secrets can be removed. Whisper shuts down 2027-02-26; Gemini 3.x Flash prices double 2027-01-01.

## 13. Rollback

- **Frontend:** promote the previous Vercel deployment `dpl_3ReFvt8yYN2ydZQDWrPeRz5KBzqa` (instant), or revert
  `5fb2718`, `5e972f3`, `77a6fe2` on `master` (newest first).
- **Edge Functions:** redeploy from `41cb316`.
- **Database:** prefer a forward fix. `backend/supabase/rollbacks/*.down.sql` exist for the transformation and polish
  migrations (newest first); data written to new tables or columns would be lost; the full pre-release backup is in
  `D:\saleem-backups\prod-2026-11-29-pre-release\`. Do not run rollbacks blindly.

## 14. Limitations

This is an authorised hosted **prototype** release: rules are not legally reviewed, advisory findings are labelled
advisory, prices are unvalidated proposals, payments are simulated, and no AI accuracy figure is claimed.
