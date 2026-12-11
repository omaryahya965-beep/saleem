# SALEEM (سَليم): Full Project Audit

| | |
|---|---|
| Audit date | 2026-11-29 |
| Repository | `omaryahya965-beep/saleem` (local clone `c:\Users\CS NET GAMES\Downloads\saleem\saleem`) |
| Audited state | `master` @ `41cb316` (2026-11-24), plus the uncommitted working tree (D227/D228) |
| Method | Static reading of the code, configuration, migrations and git history; safe local checks; one read-only HTTP fetch of the public production frontend |
| Changes made | **None** except this file. No commits, pushes, installs, migrations, DB writes, deployments or AI calls. |

**Evidence tags used throughout**

| Tag | Meaning |
|---|---|
| **VERIFIED** | Read in the code or config at the cited place, or observed by running a check |
| **INFERRED** | Follows from code that was read, but was not executed end to end |
| **UNVERIFIED** | Cannot be checked locally (hosted Supabase, Vercel settings, GitHub CI, secrets) |
| **FAILED** | A check was run and failed |
| **MISSING** | Expected and not present |

Line numbers refer to `master` @ `41cb316` unless marked "working tree". Migration names are shortened where obvious, for example `…20261117030100_v2_review.sql`.

---

## 1. Executive summary

SALEEM is an Arabic-first web app. You upload an advertisement (video, image, PDF or text post). It extracts frames and audio in the browser, then sends the content to Google Gemini through a Supabase Edge Function. It merges the model's judgement with deterministic Arabic checks and returns a report that cites rules from a Saudi rulebook. Around this core sits an organisation workflow: nine roles, review and approval with a hash-chained decision log, comments, partners, company rules, an "AI Studio" ad generator and a "SALEEM Fix" correction tool. It also has personal (individual) accounts and a public demo.

**The software engineering is substantial and mostly sound. The regulatory substance is thin.**

What is strong (VERIFIED):

- 64 tables, all with RLS, and 220 SQL functions. Every SECURITY DEFINER function pins `search_path`.
- 12 Edge Functions, all of which type-check.
- Lint shows 0 errors. TypeScript passes. 170 frontend and 281 backend unit tests pass. The production build succeeds.
- AI output is schema-validated. Citations are built from database rows, never from model text.
- Draft rules cannot reach an analysis.

What is weak:

1. **Only 15 of 238 rules apply** (VERIFIED). 12 of those are "illustrative, pending legal review" creator rules (Mawthooq, content, AI disclosure, commerce) and 3 are system checks. **Zero** SAMA, CMA, tourism, SFDA, real-estate or data-protection rules are applied. The rulebook UI still labels all 238 as «سارية ومطبقة» ("in force and applied"), including the 4 archived Hajj rules.
2. **Production frontend and backend may not match** (INFERRED, high risk). The live site serves a build of the current `master`, which needs 12 migrations that the release plan says production did not have. Production DB state is UNVERIFIED.
3. **Security** (VERIFIED code paths). The main gaps:
   - Gemini spend can be driven without limit from the public demo.
   - A client-chosen media path lets the service role read another user's audio.
   - Shared demo personas can be taken over.
   - A viewer can create organisation ads through a trigger side-door.
   - There is no CSP in production.
   - Account deletion (PDPL erasure) fails for users with review history, after it has already removed their media.
4. **No measured accuracy for the production model.** The only stored model eval is from an OpenAI model (Oct 2026, 12 cases). The gate's eval exercises regexes on 26 hand-written cases.

**Final verdict: NO-GO for real customers or public release.** It is a **CONDITIONAL GO** only for supervised investor demos, and only after the demo AI paths are capped (§21, §25).

---

## 2. Current project status

| Area | State | Tag |
|---|---|---|
| Branch / HEAD | `master` @ `41cb316`, equal to `origin/master` (pushed 2026-11-24 18:19) | VERIFIED (local remote-tracking ref + `git ls-remote`) |
| Working tree | 7 modified files (D227/D228 Gemini 429 fallback and browser auto-retry), 3 untracked files | VERIFIED |
| Local quality gate | lint, tsc, unit tests, Deno check and build all pass (§16) | VERIFIED |
| DB tests (pgTAP, RBAC/isolation integration), e2e | Not run in this audit (they need the isolated stack or would touch the dev DB) | — |
| Production frontend | Live at `https://saleem-app.vercel.app`. Its chunk names match a build of committed `master`. Prerendered pages are **not** served. | VERIFIED (HTTP GET) / INFERRED (exact commit) |
| Production database / functions / secrets | Unknown. The release plan (2026-11-22) assumed 48 migrations in production; master has 60. | UNVERIFIED |
| Programme docs | `PROGRESS.md` "Current position" is stale: it says the feature branch is awaiting review, but it is already merged and pushed. | VERIFIED |

---

## 3. Complete technology stack

| Layer | Technology (version) | Evidence |
|---|---|---|
| Frontend | React 19 (installed 19.3), Vite 8.3, TanStack Router 1.170 (file routes, `routeTree.gen.ts`), TanStack Query 5.101, Tailwind v4 tokens, Radix primitives | `frontend/package.json` |
| Fonts / RTL | IBM Plex Sans Arabic, Noto Naskh Arabic (@fontsource); `dir="rtl"` default, Radix `DirectionProvider` | `frontend/src/main.tsx:1-4`, `frontend/src/i18n/index.tsx` |
| Client media | Canvas frame extraction, WebAudio 16 kHz WAV, `pdfjs-dist ^4.10.38`, `qrcode`, `@diffusionstudio/vits-web ^1.0.3` (browser Piper TTS; model from Hugging Face), MediaRecorder MP4 rendering | `frontend/src/lib/extract.ts`, `frontend/src/features/studio/tts.ts` |
| Backend | Supabase: Postgres 17, PostgREST, GoTrue, Storage, pg_cron, pg_net, Vault | `backend/supabase/config.toml` |
| Edge Functions | Deno 2 (checked with 2.9.6). `esm.sh/@supabase/supabase-js@2.117.3`, `npm:@google/genai@3.3.0`, `deno.land/x/imagescript@1.3.0` | `backend/supabase/functions/deno.json`, `_shared/clients.ts` |
| AI | Google Gemini only. Code default `gemini-3.8-flash`. Local env sets `gemini-3.6-flash` with fallback `gemini-3.1-flash-lite`. | `_shared/providers/gemini.ts:11`, `_shared/providers/index.ts:1-4` |
| Email | Resend (optional); otherwise a console provider | `_shared/notify.ts` |
| Tests | Vitest 4.1 (frontend jsdom, backend node), pgTAP, Playwright, a custom eval harness | §16 |
| Hosting | Vercel (frontend, project `saleem`), Supabase hosted (backend) | `frontend/vercel.json`, `.vercel/project.json` (gitignored) |
| CI | GitHub Actions `ci.yml`: tsc, lint, unit tests, `npm audit`, build, deno check, Playwright. **No deploy step, no DB tests.** | `.github/workflows/ci.yml` |

---

## 4. Repository structure

| Path | Tracked files | Lines | Purpose |
|---|---|---|---|
| `frontend/src` | 261 | 64,398 | SPA: `routes/` (file routes), `features/*` (≈30 feature folders), `lib/api/*` (data layer), `i18n/` (ar/en JSON), `components/` |
| `backend/supabase/functions` | 53 | 6,676 | 12 Edge Functions + `_shared/` (providers, pipeline, rules, checks, media) |
| `backend/supabase/migrations` | 60 | 9,667 | Schema, RLS, RPCs, seed data for rules |
| `backend/supabase/rollbacks` | — | — | Down-migrations for the last 12 (23 earlier migrations have none) |
| `backend/supabase/tests` | 27 | 3,285 | pgTAP |
| `backend/tests` | 41 | 17,802 | Vitest unit + DB integration (skipped unless isolated stack) |
| `backend/eval` | 21 | 5,567 | Eval harness, cases, stored results |
| `frontend/e2e` | 4 | 440 | Playwright (3 specs) |
| `scripts/` | ~35 | — | Isolated stack, prerender, walkthroughs, fixtures, generators |
| `docs/` | — | — | `DECISIONS.md` (D1–D228, 222 entries), `saleem-v2/*` (spec, plans, reports, samples ≈25 MB of media) |

Ignored or generated (not inspected in depth): `node_modules/`, `frontend/dist/`, `frontend/test-results/`, `.iso/` (isolated stack copy), `.vercel/`, `demo/` (credential files only), `backend/supabase/.temp/`.

Untracked (VERIFIED):

- `Nada_Cream_V2_with_audio.mp4`: byte-identical to the tracked `frontend/public/sample/nada-cream-v2.mp4`.
- `SALEEM_V2_UPGRADE.md`: the owner's 2,878-line V2 brief, cited by `docs/saleem-v2/COMPREHENSIVE_UPGRADE.md` but not committed.
- `frontend/src/test/auto-retry.test.tsx`: the D228 test.

---

## 5. System architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (React SPA, Arabic RTL default)"]
    UI["Routes / features<br/>NewCheck, Promotion, Review,<br/>Rulebook, Studio, Fix, Org, Admin"]
    EX["Client media prep<br/>frames 1/s ≤768px · WAV 16kHz<br/>PDF pages + text · SHA-256"]
    TTS["Piper TTS + MP4 render<br/>(Studio / Fix)"]
  end

  subgraph Vercel["Vercel (saleem-app.vercel.app)"]
    STATIC["Static SPA + assets<br/>(prerender not served)"]
  end

  subgraph Supabase["Supabase (hosted)"]
    AUTH["GoTrue auth<br/>email+password, magic-link (demo)"]
    REST["PostgREST<br/>64 tables, RLS on all<br/>220 RPCs"]
    ST["Storage<br/>media (private), evidence (private)"]
    CRON["pg_cron<br/>fail-stuck, cleanup-media,<br/>claims, lifecycle, webhooks"]
    subgraph EF["Edge Functions (Deno)"]
      AN["analyze"]
      FX["fix"]
      SD["studio"]
      AS["ask"]
      IR["internal-rules-draft"]
      DG["diagnostics"]
      AC["account"]
      DL["demo-login"]
      RN["review-notify"]
      CM["cleanup-media"]
      WH["webhooks-deliver"]
      API["api (public read API)"]
    end
  end

  GEM["Google Gemini API<br/>(generateContent)"]
  RES["Resend (email, optional)"]
  HF["Hugging Face (TTS model)"]
  EXT["External webhook / Slack / Teams URLs"]
  CLIENT3P["3rd-party API clients (slm_ keys)"]

  UI --> STATIC
  UI -- supabase-js --> AUTH
  UI -- supabase-js --> REST
  EX -- upload --> ST
  UI -- functions.invoke --> AN & FX & SD & AS & IR & DG & AC & DL & RN & CM
  TTS --> HF
  AN -- service role --> REST & ST
  AN --> GEM
  FX & SD & AS & IR & DG --> GEM
  RN --> RES
  CRON -- pg_net + Vault secret --> CM & WH
  WH --> EXT
  CLIENT3P --> API --> REST
```

Communication (VERIFIED):

- The SPA talks directly to PostgREST, with RLS as the authorization layer, and calls Edge Functions for anything that needs the service role or an AI provider.
- Functions authenticate with `getUser(jwt)`, then use either a user-scoped client (RLS) or the service role after an explicit check.
- Cron calls functions through `pg_net` with a Vault-held secret.

---

## 6. Git and development history

### 6.1 State (VERIFIED)

- Current branch `master`, HEAD `41cb3167…` (2026-11-24 01:12 +0200). The remote `origin` is `https://github.com/omaryahya965-beep/saleem.git`, and its default branch is `master` (`origin/HEAD`).
- `git ls-remote` (read-only) confirms that the remote heads are `master` and `chore/saleem-deep-cleanup` at `41cb316`, `feature/saleem-v2-completion` at `980fd29`, `feature/gemini-integration` at `e2f9c18`, `hotfix/wizard-video-upload` at `6119624` and `integrate/pr-1-gemini` at `4a9df2c`. This is the **verified remote state**.
- 171 commits, first on 2026-10-13 ("Initial commit: Lovable-generated SALEEM app").
- The `origin/master` reflog shows pushes on 2026-10-15, 2026-11-20 (`5ed177b`, `4b09084`, `85716c7`) and **2026-11-24 18:19 (`41cb316`)**.

### 6.2 Branches

| Branch | Ahead / behind master | Status |
|---|---|---|
| `feature/saleem-v2-completion` | 0 / 6 (local is 22 ahead of its own remote ref, remote `980fd29` is in master) | Merged. Local branch is stale. |
| `chore/saleem-deep-cleanup` | 0 / 0 | Merged and pushed. |
| `hotfix/wizard-video-upload` | **1 / 63** | Its fix (`6119624`) already exists in master as `30ee60d`. Obsolete; safe to abandon. |
| `integrate/pr-1-gemini`, `origin/feature/gemini-integration`, `pr/1`, `pr/2/head` | 0 ahead | Merged history. |
| `phase-1…7`, `migrate-*`, `cleanup-structure`, `feature-audio-and-product-fixes`, `perf-report-latency`, `v2/full-run(-backup)` | 0 ahead (except `v2/full-run-backup`, reported unmerged) | Historical (October to mid-November). |
| `swarm-demo-login-…`, `swarm-rulebook-enhance-…` | 0 ahead, clean | Checked out in **foreign worktrees** under `C:/Users/CS NET GAMES/.gemini/antigravity/worktrees/…` (another tool). Merged. |

**Work at risk of loss** (VERIFIED):

- The **uncommitted D227/D228 changes** exist only in this working tree: Gemini switches model on 429, browser auto-retry, 2 new decision-log entries, a new test.
- `SALEEM_V2_UPGRADE.md` is not committed anywhere.

Nothing else is unique to a local branch. There are no stashes.

**Potential merge conflicts:** none pending. All feature branches are merged.

### 6.3 Milestones (from commits; VERIFIED)

| Date | Milestone |
|---|---|
| 2026-10-13 | Lovable-generated app imported; local Supabase schema (phase 0–1) |
| 2026-10-13/14 | Phases 2–7: design system, all screens, real pipeline (OpenAI), features, quality/CI, demo |
| 2026-10-15 | First pushes to `origin/master` |
| 2026-11-17/18 | V2: promotions/versions, rules v2 + packs/sources, review workflow, libraries, roles (9), partners, lifecycle, API/webhooks, 187 SA-* rules (v0.1) |
| 2026-11-19/20 | Gemini integration replaces OpenAI (D164–D167); V2 upgrade workflow; SALEEM Fix; merged to master as `85716c7` (2026-11-20) |
| 2026-11-21/22 | Governance audit, collaboration, workspace, AI Studio, approval-requires-analysis, personal accounts (D186–D212) |
| 2026-11-23 | One regulatory engine (D217: drafts never apply), redesign then **reverted** (D219), rulebook restored (D220), new logo (D221), rule activation of 56 SAMA/CMA rules then **reverted** |
| 2026-11-24 | Deep cleanup (D225), FK indexes, unused-function drop (D226); merged and pushed to master |
| 2026-11-24 (uncommitted) | D227 Gemini 429 fallback, D228 browser auto-retry |

### 6.4 Local versus deployed

See §17. The live frontend matches committed master (INFERRED from identical chunk naming and features). Whether the live database matches is UNVERIFIED.

---

## 7. Complete feature inventory

Status vocabulary as requested. "Tested" lists automated tests only.

| Feature | Status | Frontend | Backend | Database | Tested | Production readiness | Evidence |
|---|---|---|---|---|---|---|---|
| Landing page | Fully implemented and verified | `features/landing/*` | — | — | e2e `public.spec.ts` | Ready (copy overstates coverage; §9.7) | VERIFIED |
| Registration | Implemented but unverified | `AuthPages.tsx` SignupPage | GoTrue `signUp`, `handle_new_user` trigger | `profiles`, `user_roles` | none | Weak auth config (§11) | VERIFIED |
| Login / password reset | Implemented but unverified | `AuthPages.tsx` | GoTrue | — | e2e redirect only | Same | VERIFIED |
| Personal accounts / workspace | Implemented but unverified | `WelcomePage`, `features/personal/*` | `ensure_personal_workspace`, `ai_allowance` | `personal_workspaces` | pgTAP `p16`; no FE test | Depends on pending migration | VERIFIED |
| Organisation accounts | Implemented but unverified | `features/org/*` | `create_organization`, invites, members RPCs | `organizations`, `org_members`, `org_invites` | pgTAP (role matrix) | Admin can demote co-owners (M4) | VERIFIED |
| Personal dashboard | Implemented but unverified | `PersonalDashboard.tsx` (662 lines) | queries | — | none | — | VERIFIED |
| Organisation dashboard | Partially implemented | `DashboardPage` WorkDashboard | `submissions` filtered by `user_id` only (`lib/api/data.ts:112-114`) | — | e2e (mocked) | Not scoped to the active workspace | VERIFIED |
| Workspaces (switching) | Implemented, with inconsistencies | `orgPicker.ts`, `SiteShell` | RLS | — | `nav-model.test` | `AuditPage` and `RulePacks` pick "first managed org" instead of the active workspace | VERIFIED |
| AI Studio | Implemented but unverified | `features/studio/*` | `studio` function (Gemini or template script) | `studio_drafts`, `ai_usage` | `_shared/studio` unit tests, pgTAP `p15` | Footage generation honestly unavailable; provenance fields client-writable | VERIFIED |
| Text analysis | Implemented but unverified (live) | `NewCheckPage` | `analyze` | analysis tables | pipeline unit tests | Depends on Gemini quota | VERIFIED |
| Image analysis | Implemented but unverified (live) | `imageToFrame` | `analyze` (Gemini OCR) | `frames` | unit | Same | VERIFIED |
| Video analysis | Implemented but unverified (live) | `lib/extract.ts` | `analyze` (transcribe + analyse) | `frames`, `transcripts` | unit, docs claim one live run | ≤90 s; long wall-clock path | VERIFIED |
| PDF analysis | Implemented but unverified | `lib/pdf` | `analyze` | `frames.page_no` | unit | ≤30 pages | VERIFIED |
| Audio-only ads | **Not implemented** | `ACCEPT` has video/image/pdf only (`lib/media.ts:6-10`) | — | `submission_kind` has no audio | — | — | VERIFIED |
| Transcription | Implemented but unverified | transcript view | Gemini transcription (`gemini.ts:422`) | `transcripts` | unit (mocked) | `requires_human_review` from the model is dropped | VERIFIED |
| Compliance reports | Implemented | `ReportView`, `RuleOutcomes`, `CheckPage` | — | `findings`, `rule_checks`, `compliance_logs` | many unit + e2e | Misleading "company policies checked" line (`RuleOutcomes.tsx:281-284`) | VERIFIED |
| Regulatory references / rulebook | **Broken (misleading labels)** | `RulebookPage.tsx` | — | `rules`, `rule_packs`, `regulatory_sources` | unit + e2e | Labels draft rules as in force (§9.3) | VERIFIED |
| Risk scoring | **Not implemented** (no numeric or tiered score) | — | — | only `overall_status` + severity | — | — | VERIFIED |
| Risk acceptance | Implemented (with flaw M3) | `RiskPanel.tsx` | `request_risk_acceptance`, `decide_risk` | `promotions.risk_*` | pgTAP `p6_risk` | Flag survives role change | VERIFIED |
| Evidence extraction | Implemented | `lib/extract.ts`, evidence uploads | pixelation `media/blur.ts` | `frames`, bucket `evidence` | `extract.test` | No grounding check of AI quotes (§8) | VERIFIED |
| Content correction (SALEEM Fix) | Implemented but unverified | `features/fix/*` (FixPage 754 lines) | `fix` function | `correction_jobs` | `_shared/fix` unit, pgTAP `p10`, `p14` | Video/voice providers honestly unavailable; no deterministic test mode | VERIFIED |
| Compliance workflows (flows, presets, lifecycle) | Implemented but unverified | `FlowPanel`, `PresetsCard`, `LifecyclePanel` | ~25 RPCs | `approval_presets`, `promotion_review_steps` | pgTAP `p6_flows`, `p6_lifecycle` | — | VERIFIED |
| Case management (promotions + versions) | Implemented | `PromotionPage` (1,016 lines) | RPCs | `promotions`, `submissions` | pgTAP `p1` | Viewer side-door (M1), version hard-delete (M2) | VERIFIED |
| Review and approval | Implemented | `features/review/*` | `decide_promotion`, `can_decide`, `approval_blockers` | `review_decisions` (hash chain, immutable) | pgTAP `p3`, `review.test` | Strong core | VERIFIED |
| Comments | Implemented | `CommentsPanel` | `add_comment` etc. | `comments` | `comments.test`, pgTAP `p4` | — | VERIFIED |
| Attachments | Partially implemented (https links only, no files) | `CommentsPanel.tsx` | `add_comment` checks https | `comments.attachment_links` | — | — | VERIFIED |
| Notifications | Implemented (in-app, 20 s polling); email optional | `layout/Notifications` | `review-notify` | `notifications` | none | Email marked sent even when only logged (`review-notify`) | VERIFIED |
| Team management | Implemented but unverified | `OrgPage` | invites/members RPCs | — | pgTAP role matrix | M4 | VERIFIED |
| Role management (enable/disable roles) | **Frontend only** | `OrgRolesConfigCard.tsx:45-56` | no backend reads `enabled_roles` | `org_settings.features` | role-config unit | Server ignores it | VERIFIED |
| Rule management (platform) | Implemented | `RulePacks` ReviewStateDialog, `RulebookAdminPage` | `set_rule_review_state` (admin) | `rules.review_state` | `rulebook-v2` unit | Reviewer is free text | VERIFIED |
| Rule management (org packs / "include drafts") | **Frontend only (no effect)** | `RulePacks.tsx` OrgPackSettings | `set_org_rule_pack` saves | `org_rule_packs` (ignored by `enabledPacksFor`, `_shared/rules/applicability.ts:97-109`) | — | Misleading | VERIFIED |
| Company (internal) rules | Implemented, with upload bugs | `CompanyRulesPage`, `InternalRulesCard` | `internal-rules-draft`, RPCs | `internal_rules`, `brand_guidelines` | pgTAP `p6_internal_rules` | Invented text for scanned PDFs (`InternalRulesCard.tsx:138-140`); `.docx` read as raw ZIP | VERIFIED |
| History / audit log | Partially implemented | `HistoryPanel`, `AuditPage` | `review_events`, `verify_decision_chain` | immutable events | `history.test` | Audit page empty for compliance_lead and viewer (`AuditPage.tsx:41-43`) | VERIFIED |
| Demo accounts | Implemented (insecure, §11) | `DemoRolePicker`, demo banner removed | `demo-login` | `demo_sessions`, `demo_sandbox_orgs` | `demo-login.test` (skipped w/o iso) | H1, H3, M8 | VERIFIED |
| Administration | Implemented but unverified | `features/admin/*` | `admin_metrics`, `diagnostics` | — | none | `diagnostics` leaks cross-tenant totals; `AIProviderCard` colours unstyled | VERIFIED |
| Public read API + webhooks | Implemented but unverified | `FeaturesPage` | `api`, `webhooks-deliver` | `api_keys`, `webhook_*` | pgTAP `p7`, HMAC unit | SSRF (M6) | VERIFIED |
| Share links (brand review) | Implemented (v1) | `SharePages` | `get_shared_report`, `submit_share_review` | `share_links` (plaintext token) | none | Any reader can act as "brand" | VERIFIED |
| Arabic / English | Partially implemented | `i18n/*` | — | — | `i18n-parity.test` | Key parity good; ≈100 hardcoded Arabic strings | VERIFIED |
| Mobile responsiveness | Implemented | bottom bar, drawer | — | — | e2e ar-mobile | — | VERIFIED |
| Dark mode | **Not implemented** | tokens only on `:root` (`styles.css:10-54`) | — | — | — | — | VERIFIED |
| Ask SALEEM (assistant) | Implemented but unverified | `AskPage` | `ask` | — | `_shared/ask` unit | Org mode unmetered | VERIFIED |

**UI that looks functional but is not** (VERIFIED):

- Org rule-pack switches and "include drafts".
- The «سارية ومطبقة» badges and the "applied in automatic checking" count.
- The role enable/disable toggles.
- The "company policies checked successfully" message.
- Hardcoded fallback values in the rule dialog that present invented facts. Every rule shows "last verified 2026-11-18", plus default applicability, evidence and article texts (`RulebookPage.tsx:640, 676-688, 719`).
- A silent static 199-rule catalogue shown when the DB returns fewer than 150 rules, labelled "the complete edition… all Kingdom regulations" (`lib/api/data.ts:63-88`).

---

## 8. AI system audit

### 8.1 Providers, SDKs, models (VERIFIED)

- **Single provider: Gemini.** Legacy `LLM_PROVIDER`/`TRANSCRIPTION_PROVIDER` values are ignored and there is no cross-provider fallback (`_shared/providers/index.ts:1-4, 44-52`).
- **How Gemini is called:**
  - `analyze` and `diagnostics` use the SDK `npm:@google/genai@3.3.0`.
  - `fix`, `studio`, `ask` and `internal-rules-draft` use **raw REST `fetch`**. They therefore bypass the shared retry, fallback and error classification.
- **Models:**
  - Code default `gemini-3.8-flash` (`gemini.ts:11`).
  - Env `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL`; names must match `^gemini-[a-z0-9.-]+$`.
  - Transcription and analysis use the same model.
- **Test-only deterministic provider** (`providers/deterministic.ts:154-193`). It is enabled by `SALEEM_TEST_PROVIDER=deterministic` and refused on `*.supabase.co`. It returns empty model output, so only the rule engine produces findings.
- **Leftovers:**
  - OpenAI prices and comments (`pipeline/cost.ts`, `pipeline/schema.ts:2`).
  - `scripts/tts.mjs`, a developer script that calls OpenAI TTS.
  - Demo seed rows claiming `claude-3-5-sonnet` / `gpt-6.1-sol` / `whisper-1` (`seed.sql:48-49`, `…demo_pipeline_pair.sql`). These are demo data, not live calls.
- **Env names** (values not read): `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_THINKING_LEVEL`, `PRICE_<MODEL>`, `ANALYZE_RATE_LIMIT_PER_HOUR`, `DEMO_AI_DAILY_LIMIT`, `SALEEM_TEST_PROVIDER`, `SALEEM_FIX_VOICE_PROVIDER`, `SALEEM_FIX_VIDEO_PROVIDER`.

### 8.2 Prompts, schemas, validation (VERIFIED)

**Analysis prompt (v2)**, `providers/prompt.ts:62-123`. The system prompt:

- treats `<ad_content>` as untrusted (closing tags stripped, `:87`);
- reports injection attempts as `SYS-INJECTION`;
- says "evaluate only the listed rules, never invent rules or sources";
- forbids the model from returning `confirmed_mismatch`;
- requires subjective findings to be warnings with confidence ≤ 0.6.

`gemini.ts:391-392` adds "do not invent article numbers…". Only `llm`/`hybrid` rules are sent.

**Output** is `ANALYSIS_SCHEMA_V2` (`pipeline/schema-v2.ts:12-88`), sent as `responseJsonSchema`. It is validated by hand in `validateAnalysisV2` (`schema-v2.ts:118-187`):

- unknown fields are rejected;
- confidence and timestamps are **clamped**, not rejected;
- non-`STOP` and blocked responses are rejected.

**Hallucination controls that exist:**

- Citations are built from the DB rule row, never from model text (`pipeline/evaluate.ts:246-260`).
- Unknown rule codes are dropped (`:189-193`).
- Deterministic precedence applies (`:195-204`).
- Low-confidence violations become warnings (`:205-211`).
- Drafts, guidelines and hybrid rules are capped at warning (`:233-237`).

**Controls missing from the production (v2) path:**

1. **No evidence grounding.** Nothing checks that a quoted phrase exists in the transcript, caption or OCR, or that a frame timestamp matches a frame. That check exists only in the unused v1 `validateGeminiAnalysis` (`gemini.ts:149-161`). D164 claims "evidence-checked". FAILED claim.
2. **Silent "passed".** A rule the model omits from `rule_results` is recorded as **passed** (`evaluate.ts:269-285`). That is unsafe for a compliance product.
3. **Unverified signals are kept.** Transcription's `requires_human_review` is never read. OCR comes from the model and is fed into the "deterministic" disclosure checks (`analyze/index.ts:486, 536`).
4. **Default warning not enforced.** The v1 rule that kept rules with a default of "warning" at warning is gone, so subjective CNT rules can become violations.

**Confidence scores:** model findings carry the model's own clamped value. Deterministic findings use fixed constants (for example MAW-01 0.95, COM-01 0.9/0.65; `rules/deterministic.ts:183-258`). These are not calibrated probabilities.

### 8.3 Error handling, retry, timeout, quotas (VERIFIED)

- **Error classification** (`providers/errors.ts:26-50`) covers missing/invalid key, quota versus rate limit, overloaded and down. Google's error text is not stored, and key patterns are redacted.
- **Retry:**
  - The SDK's own retry is off. SALEEM makes 2 attempts.
  - On 503 or timeout it retries with 0/3/8/15 s waits, alternating primary and fallback.
  - It re-prompts once after a schema failure.
  - Each request has a 90 s timeout. Analysis has a 120 s budget; transcription up to 182 s.
- **Uncommitted D227** (working tree, `gemini.ts:182, 231-252`): a 429 now switches model at once.
  - Problem: the fallback `gemini-3.1-flash-lite` has **no price entry**, so `cost_usd` is null (`pipeline/cost.ts:6-20`).
  - Problem: the switch is not shared between the transcription and analysis clients.
  - Problem: the compliance judgement silently moves to a Lite model.
- **Uncommitted D228** (`ProcessingView.tsx`, working tree): up to 5 browser retries at 30–300 s. Combined with the server loop and the fact that resumed runs skip all limits (`analyze/index.ts:770-784`), this multiplies billed requests. INFERRED.
- **Quotas:**
  - 30 runs per hour per user.
  - Shared demo daily cap (default 40).
  - Personal monthly allowance (`ai_allowance`).
  - Fix ≤ 3 attempts, Studio ≤ 20.
  - **Not metered:** `try_rule` (`analyze/index.ts:681-720`), `internal-rules-draft`, org-mode `ask` (`ask/index.ts:73`), analyze resumes, and org analyses, which skip `ai_allowance` (`analyze/index.ts:780`).
- **Token accounting:** prompt, candidates, thoughts and cached tokens are summed into `analysis_runs.token_usage`. Unknown prices are stored as null, never $0.

### 8.4 Pipeline trace

```mermaid
sequenceDiagram
  autonumber
  actor U as User
  participant FE as Frontend (NewCheckPage, lib/extract, lib/pdf, lib/speech)
  participant ST as Storage (media bucket)
  participant DB as Postgres (RLS)
  participant AN as Edge Function analyze
  participant GT as Gemini (transcription)
  participant GA as Gemini (analysis)
  participant RE as Rule engine (evaluate.ts, in-process)
  participant RV as Report UI (CheckPage/ReportView)

  U->>FE: choose file + caption + context (sector, channels, flags)
  FE->>FE: frames 1/s ≤768px (≤60), WAV 16 kHz, speech probe, PDF pages+text, SHA-256
  FE->>ST: upload original, frames/, audio.wav, pages/
  FE->>DB: insert submissions (trigger forces status=queued, user_id)
  FE->>AN: functions.invoke("analyze", {submission_id})
  AN->>DB: getUser(JWT); uploader check; key present?
  AN->>DB: rate limit, demo cap, personal ai_allowance (skipped when resuming)
  AN->>DB: insert analysis_runs
  AN-->>FE: 202 Accepted (work continues in EdgeRuntime.waitUntil)
  AN->>DB: load rules (is_active, rulebook version), promotion, product, packs, sources
  AN->>ST: list frames, sign URLs (15 min)
  opt video with likely speech
    AN->>ST: download audio.wav (or original container)
    AN->>GT: transcribe (literal, Saudi Arabic, segments)
    GT-->>AN: segments
    AN->>DB: upsert transcripts
  end
  AN->>RE: selectRules (drafts/archived excluded, applicability)
  AN->>ST: fetch frames (origin-pinned, ≤512 KB each)
  AN->>GA: prompt v2 + frames (≤12 MB batches), schema v2
  GA-->>AN: OCR, signals, rule_results, findings, claims
  AN->>AN: validateAnalysisV2 (schema only, no evidence grounding)
  AN->>DB: raw_llm_output, token_usage, frames.ocr_text
  AN->>RE: deterministic checks (regex on caption/transcript/model OCR), registry, product facts, claims, merge, caps
  RE-->>AN: findings + rule_checks + coverage
  AN->>ST: pixelate evidence frames
  AN->>DB: insert findings, rule_checks; seal compliance_log; status=done; notify
  RV->>DB: poll submission, read run/findings/transcript/frames/rule_checks
  RV-->>U: report (status, findings with rule citation, coverage per authority)
```

**Per media type** (VERIFIED):

- **Text:** caption only, no Gemini media.
- **Image:** one frame; OCR by Gemini.
- **Video:** frames + WAV, or the raw container as a fallback; limited to 90 s client-side.
- **PDF:** pages + text layer. Unreadable pages make coverage partial.
- **Audio-only:** not supported.

**Runtime risk** (INFERRED): about 182 s of transcription plus 120 s of analysis can exceed the hosted Edge wall-clock limit. Resume logic exists (`step_outputs.llm_done`).

### 8.5 Does the AI actually do what is claimed?

| Question | Answer | Tag |
|---|---|---|
| Understands the content | Gemini receives frames, transcript and caption with context. No measured accuracy for Gemini exists. | UNVERIFIED |
| Extracts relevant evidence | Returns quotes and timestamps; **not grounded or validated** | VERIFIED (gap) |
| Identifies potential violations | Only against the 15 applied rules; 12 are illustrative | VERIFIED |
| Uses relevant Saudi rules | Only creator/media/commerce/AI-disclosure illustrative rules; no SAMA/CMA/MT/SFDA | VERIFIED |
| Accurate citations | Structured citation comes from the DB row, so it cannot be invented. The applied rules cite homepages (`mawthooq.sa`, `gcam.gov.sa`; GCAM has since been renamed GMedia), not articles. | VERIFIED |
| Explains why | Model-written explanation, unchecked free text | VERIFIED |
| Suggests compliant alternatives | Fix produces a validated correction plan; reports include fix text | VERIFIED |
| Uncertainty versus confirmed | Severity caps and `unable_to_verify` exist, but omitted rules become "passed" | VERIFIED (gap) |
| Avoids inventing legal articles | Prompt instruction only; free text is not checked | VERIFIED |
| Handles Arabic | `normalizeArabic` is good. Regexes ignore negation and match substrings: «غير مدفوع» counts as a paid-ad disclosure; «معدل» counts as an AI disclosure (`rules/deterministic.ts:13-31`). | VERIFIED pattern / INFERRED effect |

**Eval evidence** (VERIFIED):

- The gate's `run-eval.ts --deterministic-only` uses 26 hand-written text cases through the **v1** merge. It reports recall 0.81 and precision 1.0. Every miss is on a rule no regex can detect, and the cases were tuned together with the regexes.
- `eval:v2` uses 24 canned cases. Its last result is from 2026-11-17, before D217, so it is stale. It is not in CI.
- **There is no stored Gemini eval at all.** The only model eval is OpenAI `gpt-6.1-sol` on 12 cases (October).

---

## 9. Regulatory compliance audit

### 9.1 Sources and storage (VERIFIED)

Rules come from:

- `seed.sql` (12 v1 rules);
- `…20261117020100_v2_rules_sources_packs.sql` (copies the v1 rules into the active version `2026.11-v2` and adds 37 SAMA/CMA/SYS rules);
- `…20261117050000_v2_libraries.sql` (SYS-CLAIMS, SYS-DISCLAIMERS);
- `…20261118080100_v2_saudi_rules_v0_1.sql` (187 SA-* rules, 19 regulatory sources, 15 packs), generated from `docs/saleem-v2/data/saleem_saudi_rules_v0_1.csv` by `backend/scripts/gen-saudi-rules.mjs`.

Tables: `rulebook_versions`, `rules`, `rule_packs`, `regulatory_sources`, `rule_mappings`, `org_rule_packs`, `org_rule_overrides`, `internal_rules`, `internal_rule_versions`.

### 9.2 What actually applies (VERIFIED by counting seed SQL)

| Group | Rules | review_state | Applied? |
|---|---|---|---|
| v1 creator rules (MAW-01..04, CNT-01..06, AI-01, COM-01) | 12 | active (hard-coded) | **Yes**, illustrative, `legal_status='illustrative_pending_review'`, `source_verified=false` |
| SYS-INJECTION, SYS-CLAIMS, SYS-DISCLAIMERS | 3 | active | Yes (system checks) |
| SAMA-ADV-* | 30 | draft | No |
| CMA-CMI-* | 6 | draft | No |
| SA-* v0.1 | 187 | 183 draft, 4 archived | No |
| **Total** | **238** | 15 active · 219 draft · 4 archived | **15** |

All 238 rules have `is_active = true`. The engine requires `is_active` (`analyze/index.ts:365`) **and** excludes drafts and archived rules. `enabledPacksFor` hard-codes `includeDrafts: false` and ignores `org_rule_packs` (`_shared/rules/applicability.ts:45-55, 97-109`).

### 9.3 Activation gap in the UI (VERIFIED)

`RulebookPage.tsx` treats `r.review_state === "active" || r.is_active` as "active":

- the count at line 158;
- the filter at 199;
- the card at 250 and 272-275, showing «سارية ومطبقة»;
- the dialog at 602-610, showing «سارية ومطبقة نظامياً».

So **238 rules are shown as in force and applied, while 15 are applied**. Archived Hajj rules are included.

The same page's `RulePacks` section shows the correct state, so one rule can appear both as «سارية ومطبقة» and «مسودة». The page also uses `pending_review`/`superseded`, which the DB constraint does not allow (`…20261117020100:103-104`).

This gap was already noted to the owner after D220 and remains unfixed.

### 9.4 Authorities and domains

| Authority / domain | Applied | Drafts / archived | Notes |
|---|---|---|---|
| GMedia (media/content, Mawthooq; formerly GCAM) | 10 (MAW-01..04, CNT-01..06) | 5 SA-MEDIA | Illustrative; citations are homepages; MAW-03/04 only from user checkboxes; no licence-number check |
| Ministry of Commerce (general ads, e-commerce, competitions) | 1 (COM-01, regex + model) | 25 | General advertising is essentially COM-01 only |
| SDAIA (AI disclosure, data protection) | 1 (AI-01) | 6 SA-PD | AI-01 decided from a user flag + weak regex |
| **SAMA (financial)** | **0** | 30 + 34 | 16 deterministic financial checks exist (`rules/checks/index.ts:336-353`) but never run |
| **CMA (securities)** | **0** | 6 + 31 | Mapping "verified against official texts" (`…20261118080900`) changed no status |
| SFDA (cosmetics, food, drugs, devices) | 0 | 56 | — |
| **Ministry of Tourism** | **0** | 7 | — |
| REGA (real estate) | 0 | 19 | — |
| MOHU (Hajj) | 0 | 4 archived | Shown as in force in the UI |
| Insurance Authority | 0 | 0 | Pack says no rules |
| Influencer disclosure | MAW-01 (regex over caption + first 5 s of speech/OCR) | — | Negation-blind regex (§8.5) |
| Not represented | MoH, CST, ZATCA, a general consumer-protection law | — | MISSING |

### 9.5 Verification metadata (VERIFIED)

- All 19 SA sources are `verification='official_status_unconfirmed'` (15 `status='unknown'`, 4 `guideline`).
- `mc-ecommerce-law` and `gmedia-mawthooq` are marked `in_force`, while the rules citing them are `illustrative_pending_review`. That is inconsistent.
- **Effective dates:** `rulebook_versions.effective_from` is the publish date, not a regulation's effective date. Rules have a free-text `source_date` only.
- **Activation guard:** `rules_active_needs_review` requires `official_text_ar` and `legal_reviewed_by` for an active rule, but exempts the 4 creator/system packs. The reviewer is **free text**, not a user identity (`set_rule_review_state`, `…20261117020100:266-286`).
- The 56-rule SAMA/CMA activation (commit `c63b99d`) was reverted (`3b67590`). Whether production ever applied it is UNVERIFIED.

### 9.6 How decisions are made

It is a **combination** (VERIFIED):

- **Deterministic code decides** MAW-01, MAW-03/04, AI-01, COM-01 (regex), SYS-INJECTION and SYS-CLAIMS/DISCLAIMERS (only with an org library).
- **The AI decides** CNT-01..06, MAW-02 and company INT-* rules.
- Deterministic results take precedence; AI-only findings are capped as described in §8.2.
- **Sector detection** is keyword-based (`rules/sectors.ts:157-192`). Every authority's pack is "considered" for every analysis.

### 9.7 Advertised versus actual (VERIFIED)

- **"Every regulator" copy.** ar.json says the product considers "every regulator's rules, automatically" (lines ~4408, 4422, 4484), and the English home says "check it against Saudi regulations". The literal claim ("considered") is true, but users will read it as "covered". The per-authority coverage table does honestly show `insufficient_coverage`.
- **"Official source for every finding."** The applied rules cite homepages.
- **Privacy copy:**
  - «We don't use your content to train models» is risky if the Gemini key is on the free tier (D164 indicates a free-tier project). INFERRED.
  - The privacy page still has the placeholder «[List of processors…]».
- **The fallback catalogue** claims to be "complete" and to cover "all Kingdom regulations" (`lib/api/data.ts:71-86`).

### 9.8 Technical versus legal validation

**Technical validation:** the rule data model, versioning, applicability and draft exclusion work as designed (VERIFIED).

**Legal validation: MISSING.** No applied rule has a recorded legal review by an identifiable lawyer. No source has confirmed official status. No rule is cited at article level for the applied set. Nothing in this repository supports a claim of legal accuracy.

---

## 10. Database architecture

### 10.1 Overview (VERIFIED by replaying 60 migrations)

- **64 tables**, all in `public`, **RLS enabled on all 64**.
- **220 live functions** (226 defined, 6 dropped by D226). About 194 are SECURITY DEFINER; **all set `search_path`**.
- No views.
- **Extensions:** `pg_cron`, `pg_net`, `pgcrypto` (`extensions` schema). Vault is used but not created by migrations; it relies on the platform.
- **Enums:** `app_role`, `rule_category`, `check_type`, `severity`, `submission_kind` (video, image, text, pdf), `submission_status`, `overall_status`, `evidence_type`, `finding_source`, `platform`, `product_category`, `pipeline_step`, `org_role` (9 values), `promotion_review_status` (13), `communication_type` (4).
- **Storage:** buckets `media` (private, 25 MB, video/image/audio/pdf/json) and `evidence` (private, 25 MB). Policies are folder-based (`auth.uid()` or org UUID). There are no UPDATE policies.
- **Cron jobs:**
  - `saleem-fail-stuck` (*/5);
  - `saleem-cleanup-media` (hourly, through Vault `project_url` + `cleanup_cron_secret`);
  - `saleem-claims-reminders`, `saleem-lifecycle` (daily);
  - `saleem-webhooks` (every minute).
- **Main table groups:**
  - identity/tenancy (`profiles`, `user_roles`, `organizations`, `org_members`, `org_invites`, `org_settings`, `personal_workspaces`, `campaigns`, `plans`);
  - case (`promotions`, `products`, `submissions` = versions, `submission_assets`);
  - analysis (`analysis_runs`, `findings`, `frames`, `transcripts`, `rule_checks`, `compliance_logs`);
  - rulebook (§9.1);
  - review (`review_decisions` hash chain, `review_events`, `finding_responses`, all immutable by trigger; `promotion_review_steps`, `approval_presets*`, `approval_conditions`, `comments`);
  - libraries (`claims`, `disclaimers`, `internal_rules*`, `brand_guidelines`);
  - integrations (`partner_links`, `api_keys`, `api_rate`, `webhook_*`, `share_links`, `notifications`, `audit_events`);
  - AI (`correction_jobs`, `studio_drafts`, `ai_usage`);
  - demo (`demo_sessions`, `demo_sandbox_orgs`).

### 10.2 ER diagram (main entities)

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : id
  AUTH_USERS ||--o{ USER_ROLES : user_id
  PLANS ||--o{ PROFILES : plan_id
  AUTH_USERS ||--o| PERSONAL_WORKSPACES : user_id
  ORGANIZATIONS ||--o{ ORG_MEMBERS : org_id
  AUTH_USERS ||--o{ ORG_MEMBERS : user_id
  ORGANIZATIONS ||--o{ ORG_INVITES : org_id
  ORGANIZATIONS ||--|| ORG_SETTINGS : org_id
  ORGANIZATIONS ||--o{ CAMPAIGNS : org_id
  ORGANIZATIONS ||--o{ PRODUCTS : org_id
  ORGANIZATIONS |o--o{ PROMOTIONS : org_id
  AUTH_USERS |o--o{ PROMOTIONS : owner_id
  CAMPAIGNS |o--o{ PROMOTIONS : campaign_id
  PRODUCTS |o--o{ PROMOTIONS : product_id
  ORGANIZATIONS ||--o{ PARTNER_LINKS : org_id
  PARTNER_LINKS |o--o{ PROMOTIONS : partner_link_id
  PROMOTIONS ||--o{ SUBMISSIONS : promotion_id
  SUBMISSIONS ||--o{ SUBMISSION_ASSETS : submission_id
  SUBMISSIONS ||--o{ ANALYSIS_RUNS : submission_id
  ANALYSIS_RUNS ||--o{ FINDINGS : run_id
  SUBMISSIONS ||--o{ FRAMES : submission_id
  SUBMISSIONS ||--o| TRANSCRIPTS : submission_id
  SUBMISSIONS ||--o| COMPLIANCE_LOGS : submission_id
  ANALYSIS_RUNS ||--o{ RULE_CHECKS : run_id
  RULES ||--o{ RULE_CHECKS : rule_id
  RULEBOOK_VERSIONS ||--o{ RULES : rulebook_version_id
  RULE_PACKS |o--o{ RULES : pack
  REGULATORY_SOURCES |o--o{ RULES : regulatory_source_id
  ORGANIZATIONS ||--o{ ORG_RULE_PACKS : org_id
  RULE_PACKS ||--o{ ORG_RULE_PACKS : pack_code
  FINDINGS ||--o{ FINDING_RESPONSES : finding_id
  PROMOTIONS ||--o{ REVIEW_DECISIONS : promotion_id
  SUBMISSIONS ||--o{ REVIEW_DECISIONS : submission_id
  PROMOTIONS ||--o{ REVIEW_EVENTS : promotion_id
  ORGANIZATIONS ||--o{ APPROVAL_PRESETS : org_id
  APPROVAL_PRESETS ||--o{ APPROVAL_PRESET_STEPS : preset_id
  PROMOTIONS ||--o{ PROMOTION_REVIEW_STEPS : promotion_id
  PROMOTION_REVIEW_STEPS |o--o{ REVIEW_DECISIONS : step_id
  REVIEW_DECISIONS ||--o{ APPROVAL_CONDITIONS : decision_id
  PROMOTIONS ||--o{ COMMENTS : promotion_id
  ORGANIZATIONS ||--o{ CLAIMS : org_id
  PROMOTIONS ||--o{ PROMOTION_CLAIMS : promotion_id
  CLAIMS ||--o{ PROMOTION_CLAIMS : claim_id
  PROMOTIONS ||--o{ CORRECTION_JOBS : promotion_id
  AUTH_USERS ||--o{ STUDIO_DRAFTS : created_by
  SUBMISSIONS ||--o{ SHARE_LINKS : submission_id
  ORGANIZATIONS ||--o{ INTERNAL_RULES : org_id
  INTERNAL_RULES ||--o{ INTERNAL_RULE_VERSIONS : rule_id
  ORGANIZATIONS ||--o{ API_KEYS : org_id
  ORGANIZATIONS ||--o{ WEBHOOK_ENDPOINTS : org_id
  WEBHOOK_ENDPOINTS ||--o{ WEBHOOK_DELIVERIES : endpoint_id
  AUTH_USERS ||--o{ NOTIFICATIONS : user_id
  ORGANIZATIONS |o--o{ AI_USAGE : org_id

  PROMOTIONS { uuid id PK
    uuid org_id FK
    uuid owner_id FK
    uuid current_version_id FK
    promotion_review_status review_status
    boolean is_demo }
  SUBMISSIONS { uuid id PK
    uuid promotion_id FK
    int version_no
    uuid user_id FK
    submission_kind kind
    text file_path }
  RULES { uuid id PK
    uuid rulebook_version_id FK
    text code
    text review_state
    boolean is_active }
  REVIEW_DECISIONS { uuid id PK
    uuid promotion_id FK
    uuid submission_id FK
    text decision
    text prev_hash
    text hash }
```

### 10.3 Findings

| # | Finding | Evidence | Tag |
|---|---|---|---|
| D1 | **Account deletion fails for users with review history.** `finding_responses.actor_id` cascades from `auth.users` into a table whose trigger forbids delete. `review_events.submission_id ON DELETE SET NULL` is an UPDATE on a table that forbids update. `review_decisions.submission_id` is `restrict`. The `account` function removes storage first and ignores the error from the submissions delete. | `…20261117030100_v2_review.sql:36-37, 60, 71-80, 89, 98-100`; `functions/account/index.ts:49-64` | VERIFIED code / INFERRED runtime |
| D2 | Media path columns are client-writable on insert, and the service role downloads them unvalidated (security H2) | `…20261013000000_saleem_schema.sql:189`; trigger `…20261014020000:257-284`; `analyze/index.ts:413-416` | VERIFIED |
| D3 | Functions never revoked from `anon`. Supabase grants EXECUTE to anon by default, and `revoke … from public` does not remove it: `has_role`, `org_role_of`, `can_read_submission`, `my_usage` and others; 5 partner RPCs revoke only `from public` | `…20261118060300:198-200` and others | INFERRED (platform default) |
| D4 | SECURITY DEFINER oracles without membership checks: `ai_allowance(_org,_cap,_user)` (any org or user's usage), `approval_blockers(_pid)`, `org_role_of` | `…20261122100000:142-165`; `…20261121180000:5-29` | VERIFIED |
| D5 | Share-link tokens stored in plain text and readable by every reader of the submission; `submit_share_review` is anon-granted | `…20261014020000:452, 545` | VERIFIED |
| D6 | `studio_drafts` provenance fields (providers, status) are client-writable and copied into the audit log | `…20261121170000:52-73, 94-96` | VERIFIED |
| D7 | About 90 FK columns are unindexed; D226 indexed 10 (without `CONCURRENTLY`) | `…20261124090000` | VERIFIED |
| D8 | Missing FKs: `org_members.partner_link_id`, `review_decisions.rulebook_version_id`, `review_events.org_id`, `findings.rule_code`, actor columns | §10 of the DB agent notes | VERIFIED |
| D9 | `rule_checks.rule_id ON DELETE CASCADE`: deleting a rule erases audit outcomes | `…20261117020200` | VERIFIED |
| D10 | Duplicated state: four rule activation flags (`is_active`, `review_state`, `legal_status`, `csv_activation_status`), three check-kind columns, `rulebook_versions.is_active` vs `status`, v1/v2 overlaps (share_links vs partner_links, finding_feedback vs finding_responses, audit_events vs review_events, plans vs ai_usage) | migrations | VERIFIED |
| D11 | Unused tables: `ai_settings`, `eval_cases`, `finding_feedback` (orphaned after D226). Unused granted RPCs: `approval_blockers`, `recommend_authorities`, `current_flow_no`, `business_days_between`, `saudi_business_day_after` | grep | VERIFIED |
| D12 | Generated types are stale: `frontend/src/types/supabase.ts` covers 56 of 64 tables and 116 of 220 functions, so 9 places use untyped casts | VERIFIED |
| D13 | Migrations with top-level data edits (rule deactivation at `…20261014000000:26-37`, a backfill over all of `auth.users` at `…20261122100000:36`, clearing `selected_authorities` at `…20261122110000:12`) | VERIFIED |
| D14 | 23 of 60 migrations have no rollback file (all v1 files and 14 v2 files from `20261118080100` to `20261120110000`) | `backend/supabase/rollbacks/` | VERIFIED |
| D15 | The rollback for D226 would re-grant the dropped `admin_*` functions to anon | `rollbacks/20261124100000…down.sql:16-18` | VERIFIED |
| D16 | A superseded migration and its rollback hard-code the hosted project URL | `…20261014000000:161-162` | VERIFIED |
| — | Frontend or backend references to nonexistent tables or RPCs: **none**. Every `.from()` and `.rpc()` target exists. | grep across 107 RPC names | VERIFIED |

### 10.4 Pending production migrations

Production cannot be verified (UNVERIFIED). The repository shows:

- `RELEASE_PLAN.md` assumes production has master@`85716c7`, which is 48 migrations.
- Since then master gained **12**: `20261121100000` … `20261122110000` (10, listed in the plan), plus `20261124090000_v2_fk_indexes` and `20261124100000_v2_drop_unused_functions`. The plan does not mention the last two, and the second contradicts its "no destructive statements".
- The plan's internal counts are inconsistent ("All 8 are new files" with 10 listed; it expects 56 when master has 60).

To verify, the owner (with approval) should run `npx supabase migration list --linked --workdir backend`.

### 10.5 pgTAP

There are 27 files. 26 use `plan(1)` around a DO block; `p8_roles_matrix` has 253 assertions. The quoted "279 checks" means 26 file-level booleans plus 253.

Gaps (VERIFIED): there are no tests for:

- storage policies;
- function or table privileges (which would catch D3);
- share links, invites or `create_organization`;
- account deletion;
- cron functions.

**pgTAP is not in CI.**

---

## 11. Authentication and authorization

### 11.1 Roles (VERIFIED)

| Role kind | Values |
|---|---|
| Organisation roles (`org_role`) | owner, admin, compliance_lead, reviewer, legal, creator (marketer), external_uploader (partner), external_reviewer, viewer |
| Platform | `user_roles.role = admin` |
| Personal | individual accounts with a `personal_workspaces` row |
| Anonymous | public rulebook, demo rows, share and verify links |

Matrices: SQL `org_role_can` / `org_can`; frontend `lib/permissions.ts:54-134`, with pgTAP checking the two match for 253 cells.

### 11.2 Role × permission matrix (as implemented)

Y = allowed · C = conditional · N = denied. "FE-only" marks a cell where only the frontend denies.

| Action | Owner | Admin | Lead | Reviewer | Legal | Creator | Partner | Ext. rev. | Viewer | Personal | Enforced in |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Create advertisement | Y | Y | **N (FE-only)** | **N (FE-only)** | **N (FE-only)** | Y | C (link) | N | **N (FE-only)** | Y | DB `promotions_insert`, but bypassed through the `submissions` insert trigger (M1) |
| Run analysis | uploader only, any role | | | | | | | | | Y | EF `analyze/index.ts:742` |
| View report | Y | Y | Y | Y | case only | own | own | N | Y | own | DB `can_read_submission` / `can_read_promotion` |
| Comment | Y | Y | Y | Y | Y | C | C | C | N | — | DB `add_comment` |
| Assign reviewer | Y | Y | Y | N | N | N | N | N | N | — | DB `assign_reviewer` |
| Approve / reject | C | C | C | C (assigned) | N | N | N | N | N | — | DB `can_decide`, `approval_blockers`, never the uploader |
| Accept risk | C | C | C | C | C | N | N | N | N | — | DB `decide_risk` checks the flag only (M3) |
| Manage members | Y | C | N | N | N | N | N | N | N | — | DB member RPCs (M4) |
| Enable/disable roles | Y | Y | | | | | | | | | **FE-only**: the server ignores `enabled_roles` |
| Org rule packs | Y | Y | Y | N | N | N | N | N | N | — | DB saves, the engine ignores it |
| Company rules write/approve | Y | Y | Y | N | N | N | N | N | read | — | DB `can_manage_internal_rules`; `try_rule` ignores the feature flag |
| Platform rulebook | platform admin only | | | | | | | | | | DB `has_role(...,'admin')` |
| AI Studio | Y | Y | N | N | N | Y | N | N | N | Y | DB `can_use_studio`, EF `studio` |
| SALEEM Fix | Y | Y | N | N | N | Y / uploader | uploader | N | N | Y | DB `can_fix_promotion` |
| Ask SALEEM | Y | Y | Y | Y | Y | Y | **FE-only** | **FE-only** | Y | Y | EF `ask` accepts any membership row |
| Settings, API keys, webhooks | Y | Y | N | N | N | N | N | N | N | — | DB |
| Delete version | uploader, any role, before the first decision (M2) | | | | | | | | | | DB policy "own delete submissions" |
| Diagnostics (platform cost totals) | **Y** | **Y** | N | N | N | N | N | N | N | — | EF `diagnostics/index.ts:26-30` (should be platform admin only) |

### 11.3 Flows (VERIFIED)

- **Sign-up and sign-in:** email + password; reset by email link; no OAuth.
- **Sessions:** supabase-js session in localStorage with auto-refresh; `jwt_expiry` 3600 with rotation.
- **Route guards** are navigation only; the server decides. There is a brief window where restricted pages render before the nav loads (`SiteShell.tsx:287`). INFERRED.
- **Local auth config** (`backend/supabase/config.toml:181, 225, 227`): email confirmations off, minimum password 6, `secure_password_change=false`, MFA off. The hosted settings may differ (UNVERIFIED).
- **Demo** (`demo-login`): magic-link token for 9 shared org personas, gated by `DEMO_MODE`, a sandbox-only membership check and a per-IP limit. The individual demo creates an ephemeral 2-hour user per session; those users are banned, never deleted.

### 11.4 Consistency across layers

The DB layer is the real gate and is mostly consistent; the role matrix is mirrored in SQL and tested. The inconsistencies, all detailed in §14:

- create-ad side-door (M1);
- role toggles that are frontend only;
- org packs saved but ignored;
- Ask for externals;
- the diagnostics scope;
- risk flag persistence (M3);
- admin over co-owner (M4);
- the service-role path read (H2).

---

## 12. Frontend audit

### 12.1 Routes (VERIFIED)

| Group | Routes | Access | Data |
|---|---|---|---|
| Public | `/`, `/sample`, `/rules`, `/legal/$doc`, `/verify/$id`, `/share/$token`, `/partner/$token`, `/partner/link/$id` | anon | static (landing, sample) or RPC |
| Auth | `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/welcome`, `/invite/$token` | — | GoTrue / RPC |
| Work | `/dashboard`, `/promotions`, `/promotions/$id`, `/promotions/$id/fix`, `/checks/$id`, `/checks/$id/log`, `/new`, `/studio`, `/queue`, `/audit`, `/archive`, `/archive/$id` | signed in + nav role | real |
| Libraries / org | `/claims`, `/disclaimers`, `/products`, `/company-rules`, `/org`, `/org/$id`, `/org/$id/campaigns/$cid`, `/roles`, `/features`, `/analytics`, `/ask`, `/settings` | role / flag | real |
| Platform | `/admin/metrics`, `/admin/rules`, `/admin/eval`, `/admin/calibration` | client `platformAdmin` gate; server RPCs | real |
| Dev | `/styleguide` | DEV only | static |

- Every route is reachable, except `/verify` (QR only) and `/styleguide`.
- `/studio` is not in `pageForPath`, so any org role can open it by URL. The server still checks `can_use_studio`.
- `/archive` is legacy v1.

### 12.2 Findings (VERIFIED unless noted)

- **Misleading content:** rulebook labels (§9.3); the hardcoded rule-dialog facts; the silent fallback catalogue; the "company policies checked" line; invented PDF text in company-rule upload.
- **Workspace scoping:**
  - the dashboard list is filtered by `user_id` only (`lib/api/data.ts:112-114`);
  - with `VITE_DEMO_MODE=true`, every user's list also includes demo rows;
  - `AuditPage` and `RulePacks` pick the first managed org.
- **Audit page:** shown to compliance_lead and viewer, but works only for owner/admin (`navModel.ts:92` vs `AuditPage.tsx:41-43`).
- **i18n:**
  - 3,734 Arabic vs 3,710 English keys; the 24-key difference is Arabic plural forms (legitimate);
  - about 100 hardcoded Arabic strings, about 75 of them in `RulebookPage.tsx`, plus `RuleOutcomes.tsx:185-322`, `Domain.tsx`, `roleConfig.ts`, `enrich.ts`;
  - English shows SA-* rule codes as titles;
  - about 200 apparently unused keys (`land2`, `landing`).
- **RTL:** good; logical properties almost everywhere. Arabic typography: IBM Plex Sans Arabic + Noto Naskh.
- **Theme:**
  - light only;
  - the 17 `dark:` classes in `AIProviderCard.tsx` and its colour classes generate no CSS, because `styles.css:59` resets Tailwind colours;
  - landing, sample and public `/rules` use a separate public palette; login and signup are inside the app shell (not isolated).
- **States:** consistent skeleton, empty and error components on main pages. About 15 components have queries with no error state (`WorkSummary`, `RoleWorkload`, `AuditPage`, `RolesPage`, `UsageMeter`, …).
- **Forms and accessibility:**
  - forms use hand-written validation (no zod);
  - about 460 `aria-*` attributes, labelled fields and a skip link;
  - raw `error.message` is shown in two admin cards.
- **Code health:**
  - `noUnusedLocals:false` and the unused-vars lint rule is off, so unused imports accumulate;
  - two report stacks (v1 `CheckPage`/`ReportView`/`Archive` and v2 `PromotionPage`/`FindingsWorkspace`);
  - 13 TS/TSX files over 600 lines (`NewCheckPage` 1,024, `PromotionPage` 1,016, `landing/sections` 975, …).
- **Uncommitted UI change** (working tree): D228 auto-retry in `ProcessingView.tsx` is coherent with D227. Its caveats:
  - the counter increments even when the RPC fails;
  - every open tab retries;
  - only the owner retries.
  - It also removes the misleading ETA and drops `AuthorityCoveragePanel` from the personal check form, leaving that export unused.
- `routeTree.gen.ts` shows as modified, but the content is identical (a line-ending artefact).

---

## 13. Backend audit

| Endpoint | Purpose | Authentication | Authorization | Dependencies | Status | Risks |
|---|---|---|---|---|---|---|
| `analyze` `{submission_id}` | Run/resume pipeline (202 + background) | JWT `getUser` | uploader only, not demo rows | Gemini SDK, all analysis tables, `media` | Used by FE | Resumes skip all limits; org runs skip allowance; media path trust (H2); 846 lines |
| `analyze` `{try_rule}` | Test one company rule | JWT | `org_role_can(manage_company_rules)`, same org | Gemini | Used by FE | **Unmetered**; ignores feature flag; failures return HTTP 200 |
| `account` `delete` | Self-erasure | JWT | self + email confirm | auth.admin, storage, tables | Used by FE | Not transactional; fails on immutable rows (D1); no demo guard |
| `api` GET `/v1/...` | Public read API | `slm_` key (hashed), 60/min | key scopes, `org_id` | promotions, findings, decisions | External only | Latest run not filtered by status; no pagination |
| `ask` | Assistant over rules/promotions | JWT, user client (RLS) | membership row / personal | Gemini REST | Used by FE | **Org mode unmetered**; externals pass; answer text not validated |
| `cleanup-media` | Owner media delete + hourly retention | JWT, or `x-cron-secret` | uploader / cron | storage | FE + cron | Orphan age from the first entry's `created_at` (may purge fresh uploads; INFERRED); 1,000-folder cap; non-constant-time compare |
| `demo-login` | Demo sessions | none (`verify_jwt=false`) | `DEMO_MODE`, allow-list, sandbox-only, IP limit | auth.admin, demo tables | Used by FE | `listUsers(perPage:1000)`; constant salt fallback `"saleem-demo"` (`:48`); unbounded ephemeral users |
| `diagnostics` | Gemini config probe + usage totals | JWT | platform admin **or any org owner/admin** (`:26-30`) | Gemini `models.get`, `analysis_runs` | Used by FE | **Cross-tenant aggregates** (`:37-39`, unfiltered service-role select); truncated at 1,000 rows (`max_rows`) |
| `fix` `estimate`/`generate` | Correction plan | JWT, user client | job creator + `can_fix_promotion`, ≤3 attempts, demo cap | Gemini REST | Used by FE | No `ai_usage` row; no retry/fallback; no deterministic test mode |
| `internal-rules-draft` | Draft INT- rules from a guideline | JWT | `can_manage_internal_rules` | Gemini REST (≤40k chars) | Used by FE | **Unmetered** |
| `review-notify` | Email pending review notifications | JWT | caller can read the promotion | Resend | Used by FE | Marks `emailed_at` even with the console provider; email secrets not in the release plan |
| `studio` | Script/scene/review/estimate | JWT, user client | creator + `can_use_studio` + allowance + demo cap | Gemini REST or template | Used by FE | `ai_usage` only on success |
| `webhooks-deliver` | Deliver webhooks (HMAC) | cron secret | — | external URLs | Cron | **SSRF** (any `https://`, redirects followed, 300 chars of the response stored and readable); no row claiming (double-send on overlap) |

Cross-cutting (VERIFIED):

- **CORS** is `*` for all functions (`_shared/http.ts:3-7`).
- **Validation** is hand-rolled `typeof` checks; malformed JSON becomes `{}`.
- **Error shapes** come in three different styles (for example `demo_quota` vs `code:demo_quota`).
- **Gemini call code** is duplicated four times.
- **Logging** is structured JSON with no secrets and no content. There is no request ID.
- **Default URLs disagree:** `APP_URL ?? "https://saleem.app"` vs the auth `site_url` `saleem-app.vercel.app`.
- **Broken script:** root `verify:backend` calls a backend script that does not exist (FAILED by inspection).

---

## 14. Security findings

No Critical findings. Severity reflects a public deployment with `DEMO_MODE` on (UNVERIFIED in production).

| ID | Severity | Title | Affected files / lines | Description and impact | Remediation |
|---|---|---|---|---|---|
| H1 | **High** | Unbounded Gemini spend from the public demo and org paths | `analyze/index.ts:681-720` (try_rule), `:770-784` (resume skips limits); `ask/index.ts:73`; `internal-rules-draft/index.ts`; `backend/scripts/demo-seed.ts:139` (demo enables `ask_saleem`, `internal_rules`) | Anonymous visitors using the owner/admin/lead demo persona can call unmetered paths in a loop; any org admin can too. Billing exposure, quota exhaustion for all users. D228 browser retries add more calls. | One atomic metering RPC (`ai_allowance` + `ai_usage` + demo cap + per-user rate) used by every model call, including resumes; Google Cloud budget cap; keep `DEMO_MODE` off until fixed |
| H2 | **High** | Cross-tenant media read through a client-set path | `…20261013000000_saleem_schema.sql:181-190` (insert grant/policy); `…20261014020000_product_features.sql:257-284` (trigger ignores paths); `analyze/index.ts:413-416` (service-role download) | A user inserts a submission whose `audio_path` names another user's object; the service role downloads it, and the transcript lands in the attacker's report. Needs the victim's user and submission UUIDs, which co-members, former members and verify links expose. | Force paths to `${auth.uid()}/${new.id}/…` in the trigger or revoke those columns; in `analyze`, refuse any path not prefixed `${sub.user_id}/${sub.id}/` |
| H3 | **High** | Shared demo personas can be taken over or broken | `demo-login/index.ts:59-83`; `config.toml:227` (`secure_password_change=false`); `account/index.ts:21-66`; `remove_org_member` (`…product_features.sql:195`); `create_api_key` (`…api_webhooks.sql:76-88`) | A visitor can set a password on a shared persona (keeping access after `DEMO_MODE` is off), delete the persona, leave the org, demote other personas, or mint 365-day API keys and webhooks. | Block account, password, membership, settings, keys and webhooks for demo users server-side; per-session sandbox orgs |
| H4 | **High** (INFERRED) | Old hard-coded demo password in git history | commits `9205d1c`, `54b631a` (removed in `b7a9838`/`53a36fd`); `docs/DECISIONS.md` D152 | Anyone with the repository can read the old password. D152 said the old hosted accounts must be rotated; that is unverified. | Confirm the accounts are deleted or rotated and that `admin@` has no platform admin role; consider a history scrub |
| M1 | Medium | Roles without `create_promotion` can create org ads | `…product_features.sql:279` (`is_org_member` with no role list); `…v2_promotions.sql:193-198` (SECURITY DEFINER auto-creates the promotion) | Viewer, reviewer, legal and lead can create and analyse org ads; reviewer and lead can submit them. | Role check in the trigger; negative pgTAP test |
| M2 | Medium | Uploader can hard-delete a version before the first decision | `…saleem_schema.sql:193-194` | Cascades away findings, reviewer comments and responses while in review, even after leaving the org. | Revoke DELETE; delete drafts through an RPC only |
| M3 | Medium | Risk-acceptor flag survives a role change | `set_risk_acceptor` (`…roles.sql:616-627`), `set_org_member_role`, `decide_risk` (`…risk_acceptance.sql:54-63`) | A demoted viewer can still accept risk. | Clear the flag on role change; re-check the role and feature in `decide_risk` |
| M4 | Medium | An admin can demote or remove co-owners | `…product_features.sql:181-198` | Contradicts RBAC.md. | Refuse owner targets for non-owners |
| M5 | Medium | No Content-Security-Policy in production | `frontend/vercel.json`; `frontend/public/_headers` (Netlify/CF format, ignored by Vercel) | The live response has HSTS, `X-Frame-Options: DENY` and nosniff (VERIFIED by GET) but no CSP; sessions are in localStorage. | Add the CSP to `vercel.json`; move the inline script out of `index.html` |
| M6 | Medium | Webhook SSRF | `…api_webhooks.sql:126`; `webhooks-deliver/index.ts:178-179` | Any https URL, redirects followed, response text readable by owner/admin, reachable through H3. | Block private/metadata ranges; `redirect:"manual"`; do not store bodies |
| M7 | Medium | No platform ceiling on org AI spend | `analyze/index.ts:780`; `org_settings.features.ai_limits` owner-writable | Org analyses are never metered. | Plan limits in a table owners cannot write; enforce in every function |
| M8 | Medium | Shared demo sandbox exposes visitors' uploads to each other | `demo-seed.ts`; no purge | A visitor who uploads a real ad exposes it to the next visitor. | Per-session sandbox or scheduled purge; warning notice |
| M9 | Medium (INFERRED for prod) | Weak auth configuration | `config.toml:181, 225, 227` | No email confirmation, 6-character passwords, no MFA for people who approve regulated ads. | Check hosted settings; confirmation, ≥10 characters + leaked-password check, TOTP for deciders |
| M10 | Medium | PDPL erasure broken / partial | `account/index.ts:49-64`; D1 | Erasure requests fail after media is removed; the account remains. | One transactional RPC that anonymises immutable rows instead of deleting them; test it |
| L1 | Low | `diagnostics` returns cross-tenant platform totals to any org owner/admin, including demo personas | `diagnostics/index.ts:26-39` | Business metadata leak. | Platform admin only |
| L2 | Low | `ai_allowance`, `approval_blockers`, `org_role_of` answer for any org/user/promotion | `…20261122100000:142-165`, `…20261121180000:5-29` | Metadata oracles. | Membership checks |
| L3 | Low | Functions executable by anon by default | §10 D3 | Least privilege. | `revoke … from anon` explicitly; privilege pgTAP test |
| L4 | Low | Share tokens in plaintext, readable by all submission readers | `…product_features.sql:429-475` | Insider can pose as the brand. | Hash tokens |
| L5 | Low | Ask accepts external and pending members | `ask/index.ts:33-35` | Unmetered cost. | Server-side role list |
| L6 | Low | Removed members keep access to their own uploads and promotions | `can_read_*` `user_id`/`owner_id` clauses | Post-offboarding access. | Tie access to active membership for org content |
| L7 | Low | Studio provenance forgeable | §10 D6 | Audit integrity. | Column grants or trigger |
| L8 | Low | Constant `DEMO_IP_SALT` fallback; `demo_sessions` IP hashes kept forever | `demo-login/index.ts:48` | Re-identification of IPv4 hashes. | Fail closed; retention |
| L9 | Low | Demo breaks after about 1,000 auth users | `demo-login/index.ts:59, 137` | Availability. | Look up by email; delete ephemeral users |
| L10 | Low | Raw provider error text stored client-readable | `analyze/index.ts:836` | Info leak (small). | Store codes only |
| L11 | Low | Fix prompt does not strip `</ad_content>` | `_shared/fix.ts:113` | Prompt injection surface. | Reuse `esc()` |
| L12 | Low | `imagescript@1.3.0` decodes untrusted images; runtime CDN imports with no tracked `deno.lock` | `analyze/index.ts:32`, `_shared/clients.ts:3` | Supply chain. | Pin and lock; consider a newer decoder |
| I1 | Info | CORS `*` on every function | `_shared/http.ts:4` | Bearer tokens make this low risk. | Restrict origins |
| I2 | Info | No secrets in tracked HEAD files; built bundle contains only the publishable key | grep | — | — |
| I3 | Info | `.gitignore` re-ignores `.env.example` (`.env*` after `!**/.env.example`) | `.gitignore:73` | New examples would be silently ignored. | Reorder |
| I4 | Info | XSS: only `dangerouslySetInnerHTML` is the QR SVG (`LogPage.tsx:24,192`); AI text rendered as React text; SQL is parameterised | — | No findings. | — |
| I5 | Info | Prompt injection: content tagged untrusted; AI cannot approve or activate anything without a human | `providers/prompt.ts:66, 87` | Residual: "no findings" output lowers friction where self-approval is on (still blocked for financial and partial-coverage cases) | — |
| I6 | Info | Privacy | `…20261117030100:494-515` | Submitted/approved media, transcripts, findings and comments kept indefinitely; no retention schedule; the privacy page has a placeholder for processors | Define retention; name Google as processor |

`npm audit` was not run (it is a network call). Version numbers alone show nothing obviously vulnerable; `pdfjs-dist` 4.10 is past CVE-2024-4367.

---

## 15. Code quality assessment

**Good** (VERIFIED):

- No `console.log`/`debugger` in source.
- 0 TODO/FIXME.
- Lint has 0 errors (31 react-refresh warnings).
- Strong decision log (D1–D228).
- The isolated-stack safety tooling (`scripts/isolated-stack.mjs`, `backend/tests/helpers/db-guard.ts`) is thoughtful.

**Debt** (VERIFIED):

- **Duplication:** four raw Gemini clients outside the shared provider; two report stacks (v1/v2); repeated "first managed org" pickers; three `fail` helpers; three copies of `deno.json` import maps; authority labels defined twice.
- **Legacy:** v1 tables and paths (`batches`, `share_links`, `finding_feedback`, `/archive`); OpenAI remnants; the TanStack Start lint rule; Netlify `_headers`/`_redirects`; the unused v1 `analyze()`/`SYSTEM_PROMPT`.
- **Large files:** `saudiRulesCatalog.ts` (6,888 lines, data used only as a silent fallback), `NewCheckPage.tsx` 1,024, `PromotionPage.tsx` 1,016, `analyze/index.ts` 846, `…20261120100000_v2_upgrade_workflow.sql` 851.
- **Weak static guarantees:** unused-vars checks off; stale generated types with 9 `as unknown as` casts; backend `package.json` does not declare `vitest`/`@supabase/supabase-js` (hoisted from the frontend).
- **Repository weight:** about 25 MB of tracked media in `docs/` and `public/` (17 files over 500 KB); `.git` is 83.6 MB; two webm fixtures duplicated in `backend/tests/fixtures` and `frontend/public/demo` (intentional).
- **Stale documentation:**
  - `PROGRESS.md` "Current position" (`docs/saleem-v2/PROGRESS.md:8-46`);
  - `PROJECT_GUIDE.md` ("9 migration files", supabase-js 2.49.1, OpenAI secrets, recommends `db push`);
  - `RELEASE_PLAN.md` (counts and destructive-statement claim);
  - `CLAUDE.md` quality gate lists `npx supabase db reset --workdir backend`, which targets the **dev** DB and contradicts the project's own "never reset the dev DB" rule and README;
  - `docs/SALEEM_DEEP_CLEANUP_REPORT.md:15` claims "no authorization gap" (disputed, §14) and "nothing was pushed" (no longer true).

---

## 16. Testing results

### 16.1 Commands executed in this audit

All were local, did not write to the repository and did not contact hosted services. Repository status was compared before and after: unchanged.

| # | Command | Result |
|---|---|---|
| 1 | `npm run lint` | **PASS**: 0 errors, 31 warnings (react-refresh only-export-components) |
| 2 | `npm --workspace frontend exec tsc -- --noEmit -p .` | **PASS**: 0 errors |
| 3 | `npm --workspace frontend run test` (DB env vars unset) | **PASS**: 35 files, **170 tests passed**, 0 failed (includes the untracked `auto-retry.test.tsx`) |
| 4 | `npm --workspace backend run test` (DB and AI env vars unset) | **PASS**: 24 files passed, 3 skipped; **281 tests passed, 31 skipped** (DB suites `rbac`, `workflows`, `isolation`, `demo-login` need the isolated stack). The D227 `gemini-v2.test.ts` is included. |
| 5 | `deno check --cached-only backend/supabase/functions/*/index.ts` (cached Deno 2.9.6, no downloads) | **PASS**: all 12 functions |
| 6 | `npx vite build --outDir <scratchpad>/dist` + `node scripts/prerender.mjs <scratchpad>/dist` | **PASS**: build succeeded, 13/13 routes prerendered. Warnings: deprecated `advancedChunks` option, chunk-size warning (largest `ort.min` 532 KB / 130 KB gzip). The prerender step reads public pages from the local dev Supabase (read-only). |
| 7 | `curl` GET of `https://saleem-app.vercel.app/`, `/rules` and several public JS chunks | See §17 |

### 16.2 Not run, and why

| Check | Reason |
|---|---|
| `npx supabase db reset` + pgTAP (27 files) | Would reset a database. The CLAUDE.md command targets the dev DB, which the owner forbids; the isolated stack was not started (it writes `.iso/` and Docker state). |
| Backend DB/integration suites | Need the isolated stack |
| Playwright e2e | Rebuilds into `frontend/dist`; reads the dev backend when reachable |
| `eval -- --deterministic-only` | Fetches rules from `VITE_SUPABASE_URL` unless `--offline`; low value (v1 merge) |
| `npm audit` | Network call |
| GitHub CI status (`gh run list`) | Permission denied in this session. CI health is **UNVERIFIED**. |

The previous session reported pgTAP 27/279, Playwright 51/51 and backend 306 on 2026-11-23. Those are historical reports and were not re-verified here.

### 16.3 Coverage gaps (VERIFIED)

- Handlers with no tests: `account`, `api`, `ask`, `fix`, `studio`, `diagnostics`, `review-notify`, `webhooks-deliver`, `internal-rules-draft`, the cron path of `cleanup-media`.
- No tests for:
  - account deletion with review history;
  - demo-cap bypasses;
  - media path validation;
  - the viewer create-ad side-door;
  - storage policies;
  - function privileges;
  - share links;
  - webhook SSRF.
- Signed-in e2e flows are mocked; no e2e runs against a real backend in CI.
- **CI does not run pgTAP, DB integration suites, migrations or any eval.**
- No Gemini accuracy evaluation exists.

---

## 17. Deployment status

| Question | Answer | Tag |
|---|---|---|
| Frontend host | Vercel, `https://saleem-app.vercel.app` (Server: Vercel, `x-vercel-cache: HIT`, region fra1) | VERIFIED |
| Does production frontend match local code? | The live entry chunk (`index-C3GGmYoB.js`) differs in hash from a local build of the working tree, but the chunk graph is the same. It includes the lazy English dictionary (D-F, 2026-11-23), `PersonalDashboard`, and a separate `RegulatoryCoverage` chunk, which the **uncommitted** `NewCheckPage.tsx` change would remove. | VERIFIED (HTTP) |
| Does it match the default branch? | Very likely a build of committed `master` (41cb316) or very close to it, probably auto-deployed after the 2026-11-24 push | INFERRED |
| Prerendering in production | **Not served.** `/` and `/rules` return a 1.4–1.7 KB SPA shell with no `id="prerender"`, unlike the local build. Probably no Chromium in the Vercel build, so `prerender.mjs` falls back to SPA only. | VERIFIED (HTTP) / INFERRED (cause) |
| Security headers | HSTS, `X-Frame-Options: DENY`, nosniff present; **no CSP** | VERIFIED |
| Production DB migrations synchronised? | Unknown. The live frontend calls `workspace_overview` (migration `20261121120000`, listed as pending in `RELEASE_PLAN.md`) and personal-workspace features (`20261122100000`). If production still has 48 migrations, the dashboard and personal flows break. | **UNVERIFIED, high risk** |
| Edge Functions deployed version | Unknown | UNVERIFIED |
| Secrets (`GEMINI_API_KEY`, `DEMO_*`, `APP_URL`, email, Vault `project_url` / `cleanup_cron_secret`) | Unknown | UNVERIFIED |
| Production AI configured | Unknown. Docs say the Gemini key was on the free tier (≈20 requests/day per model). | UNVERIFIED |
| CI/CD | CI checks only; no deploy pipeline; Supabase deploys are manual | VERIFIED |
| Domain | Only `saleem-app.vercel.app`. Code falls back to `https://saleem.app`; demo emails use `@demo.saleem.app`; ownership of either is unverified. | VERIFIED / UNVERIFIED |
| Ready for real customers | No (§18) | — |

**Owner action to verify** (needs your explicit approval; read-only):

- `npx supabase migration list --linked --workdir backend`
- `npx supabase functions list --linked`
- the Supabase dashboard secrets list
- the Vercel production-branch setting

---

## 18. Product readiness

**Definitions used:**

| Stage | Meaning |
|---|---|
| Working prototype | Main flows run end to end on real infrastructure |
| MVP | A narrow user gets correct, honest value without hand-holding, safely and with bounded cost |
| Pilot-ready | MVP + verified rules for the pilot's sector + support, monitoring, data agreements |
| Production-ready | Pilot-ready + security hardening, backups/restore tested, SLAs, CI deploy, legal review of content |
| Enterprise-ready | Production + SSO/MFA, audit exports, retention controls, DPA, penetration test, regulator-grade citations |

**Where SALEEM is:** a **working prototype with an unusually complete governance workflow**. It is not an MVP yet, because rule labels are dishonest, AI cost is unbounded and accuracy is unmeasured.

| Audience | Readiness | Why |
|---|---|---|
| Individual content creators | Close to MVP after P0/P1 | Creator rules (disclosure, Mawthooq, AI disclosure, content) are the only applied set; they are illustrative and regex-weak |
| Marketing agencies | Prototype | Workflow exists; sector rules missing; shared-demo and permission gaps |
| Saudi financial institutions | **Not ready** | 0 SAMA/CMA rules applied; no legal verification; no MFA |
| Tourism companies | **Not ready** | 0 tourism rules applied |
| Enterprise compliance teams | **Not ready** | Above, plus erasure bug, CSP, SSO/MFA, retention |
| Investor demonstrations | **Yes, with conditions** | Strong visible workflow and real Gemini analysis; must cap demo AI paths first and present rule coverage honestly |
| Pilot customers | Conditional (creators only, free, supervised) | After P0 + P1 |
| Public production release | **No** | P0 blockers |

**What can genuinely be demonstrated today** (assuming production DB and secrets are in place, UNVERIFIED):

- upload → Gemini analysis → report with creator-rule findings and evidence frames;
- version comparison;
- review/approve with hash-chained decisions;
- comments;
- partner link;
- AI Studio script plus local Arabic TTS video;
- SALEEM Fix text/overlay corrections;
- personal accounts.

**What cannot be honestly demonstrated:** financial, tourism or healthcare compliance checking; "all regulators"; legally verified citations.

---

## 19. Previous work verification

| Topic | Claimed (docs) | Actual | Tag |
|---|---|---|---|
| SALEEM V2 | Complete, merged | Merged to master and pushed (2026-11-24). `PROGRESS.md` still says it is awaiting review. | VERIFIED |
| Gemini integration | Sole provider; "schema-validated and evidence-checked" (D164) | Sole provider ✔. Evidence check **not** in the v2 path ✖. Fallback on 429 is only in the working tree (D227). | VERIFIED |
| Live Gemini runs | 8 of 10 authorised requests on the isolated stack (commit `980fd29`) | Documented with media in `docs/saleem-v2/samples/live-gemini/`; no stored eval metrics | VERIFIED (docs) |
| Personal workspaces | Implemented (D211–D215) | Code and migrations present; pgTAP `p16`; frontend untested | VERIFIED |
| AI Studio | Implemented with honest provider statuses (D207) | Matches; footage/voice providers honestly unavailable | VERIFIED |
| Governance workflows | Implemented (D186–D206) | Present and pgTAP-covered; gaps M1–M4 | VERIFIED |
| Role/permission matrix | 9 roles, enforced server-side | Mostly; FE-only cells exist (§11.2) | VERIFIED |
| Demo accounts | Hardened (D187, D204, D215) | Partly: cap missing on 4 paths; shared personas takeover; individual demo isolated ✔ | VERIFIED |
| Regulatory rule management | 238 rules; activation reverted (D219/D220) | 15 applied; UI says 238 in force; gap acknowledged but not fixed | VERIFIED |
| Dashboard redesign | Reverted (D219); personal home redone (D221) | Matches | VERIFIED |
| Rulebook "flat list" (owner preference, D220) | Restored byte-for-byte to `85716c7` | Later commit `ff30e2e` (D224) groups rules under clickable authorities. Confirm this was the owner's request. | VERIFIED (code) / UNVERIFIED (intent) |
| Production deployment issues | Wizard upload bug fixed (D208), hotfix branch kept | Fix is in master (`30ee60d`); hotfix branch obsolete | VERIFIED |
| Migration synchronisation | 10 pending, rollbacks for all | 12 pending vs the plan's baseline; rollbacks for those 12; 23 older migrations have none; plan stale | VERIFIED |
| Financial and tourism expansion | 101 SAMA/CMA rules mapped and verified | All drafts; never applied; mapping changed no status | VERIFIED |
| Project cleanup (D225/D226) | Dead code removed, −19% JS, no auth gap | Removals verified; "no authorization gap" disputed; "nothing pushed" outdated | VERIFIED |
| Security audit V2 | Most items pass | D186, D189, D198, D204 fixed; D187 partial; several "Pass" rows contradicted (M1, M2, H2, H3) | VERIFIED |

---

## 20. Completion assessment

Each score is the share of the listed criteria that are met (½ for partial), rounded to the nearest 5%. The criteria are mine, chosen for a compliance SaaS; they are not an industry standard. The scores measure evidence, not effort.

| Category | Criteria (✔ met, ½ partial, ✖ not) | Score |
|---|---|---|
| Frontend | ✔ all routes wired to real backend objects · ✔ every RPC/table exists · ✔ lint/tsc/build pass · ✔ unit tests pass · ✔ loading/empty/error on main pages · ✔ mobile · ½ i18n (keys ✔, ~100 hardcoded Arabic) · ✖ truthful status labels · ✖ consistent workspace scoping · ✖ dark mode | 6.5/10 = **65%** |
| Backend | ✔ all functions type-check · ✔ auth on every function · ½ authz after auth (diagnostics, try_rule) · ✖ uniform AI metering · ½ input validation · ✖ consistent error contract · ✖ handler tests · ✖ transactional destructive ops | 3/8 = **40%** |
| Database | ✔ RLS on all tables · ✔ `search_path` on all definer functions · ✔ pgTAP suite exists · ✔ no dangling references · ✖ rollbacks for all migrations · ½ FK indexes · ✖ least-privilege grants · ✖ current generated types | 4.5/8 = **55%** |
| Authentication | ✔ sign-up/in/reset · ✔ session refresh/rotation · ✖ email confirmation · ✖ password policy · ✖ MFA · ✖ secure demo login | 2/6 = **35%** |
| Authorization | ✔ server-side role matrix · ✔ matrix tested (253) · ✔ row-level org isolation · ✖ no FE-only cells · ✖ consistent privilege changes (M3/M4) · ✖ service-role paths fully scoped (H2, diagnostics) | 3/6 = **50%** |
| AI engine | ✔ real provider integrated · ✔ schema-validated output · ✔ error classification/retry/timeouts · ✔ citations constrained to DB · ✖ evidence grounding · ✖ complete metering/pricing · ✖ measured accuracy on Gemini · ✖ uncertainty surfaced (omitted rule = passed) | 4/8 = **50%** |
| Compliance engine | ✔ versioned rule model (packs, sources) · ✔ drafts cannot apply · ✖ applied rules legally verified · ✖ financial rules applied · ✖ tourism rules applied · ½ media/influencer (applied but illustrative) · ✖ article-level citations · ✖ UI matches engine | 2.5/8 = **30%** |
| Security | ✔ no secrets in HEAD · ✔ RLS everywhere · ✔ no XSS/SQLi found · ✖ AI spend bounded · ✖ media path validated · ✖ demo personas hardened · ✖ CSP · ✖ webhook egress filtering | 3/8 = **40%** |
| Testing | ✔ unit tests pass · ✔ Deno check · ✔ pgTAP exists · ½ e2e (signed-in mocked) · ✖ DB tests in CI · ✖ handler tests · ✖ Gemini eval · ✖ current v2 eval | 3.5/8 = **45%** |
| User experience | ✔ consistent design system · ✔ RTL and Arabic typography · ✔ mobile · ✖ accurate status claims · ½ complete English · ✖ dark mode | 3.5/6 = **60%** |
| Production deployment | ✔ frontend live · ½ frontend matches master (inferred) · ✖ DB migrations verified · ✖ secrets verified · ✖ CSP · ✖ deploy pipeline / gating | 1.5/6 = **25%** |
| **MVP readiness** (creators) | ✔ upload→report works · ✖ honest rule labels · ✖ bounded AI cost · ✖ measured accuracy · ✖ verified production state · ½ safe account handling | 1.5/6 = **25%** |
| **Enterprise readiness** | ✔ governance workflow · ✔ immutable decision log · ✖ SSO/MFA · ✖ retention/erasure · ✖ legal-grade rules · ✖ pen test · ✖ CSP/hardening · ✖ SLA/monitoring | 2/8 = **25%** |

---

## 21. Critical blockers (P0)

1. **Verify the production backend version.** The live frontend appears to be master, which needs 12 migrations the release plan says production lacked. Until this is confirmed, production may be partly broken.
2. **Bound AI spend:** H1 (demo and org paths, resumes, D228 retries) and M7.
3. **Fix H2** (media path) and **H3** (demo persona takeover). Until then, keep `DEMO_MODE` off in production or put it behind a budget cap.
4. **Stop the rulebook from claiming draft rules are in force** (§9.3), and remove the silent fallback catalogue and invented dialog facts. Without this the product misinforms users about legal status.
5. **Fix account erasure** (D1/M10). PDPL obligations apply to a Saudi product.
6. **Commit or discard the D227/D228 working-tree changes.** Add the missing price entry for the fallback model before shipping them.

---

## 22. Prioritized roadmap

Complexity: S ≈ under a day, M ≈ 1–3 days, L ≈ a week or more. The type column separates bug fixes (Bug), security (Sec), technical debt (Debt), new development (New) and regulatory validation (Reg).

### P0: Critical blockers

| # | Type | What | Why | Files | Depends on | Cx | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| P0-1 | Ops | Read-only check of production: migration list, function versions, secrets, Vault entries, Vercel production branch | Frontend/backend mismatch risk | `docs/saleem-v2/RELEASE_PLAN.md` (update) | Owner approval | S | Written record of the production state; plan updated to 60 migrations, including the D226 drop |
| P0-2 | Sec | Single atomic AI metering RPC used by `analyze` (new runs + resumes + `try_rule`), `ask` (both modes), `internal-rules-draft`, `fix`, `studio`; record `ai_usage` on every attempt; Google budget alert | H1, M7 | `functions/*/index.ts`, new migration | — | M | Tests show each path refuses past the cap; demo cap applies to all; resume counted |
| P0-3 | Sec | Force/validate media paths (trigger + `analyze` prefix check) | H2 | `…product_features.sql` trigger (new migration), `analyze/index.ts:413` | — | S | Negative test: a foreign path is refused at insert and in `analyze` |
| P0-4 | Sec | Demo hardening: block password/account/member/settings/API-key/webhook changes for sandbox users; per-session sandbox org or purge | H3, M8 | `account`, member RPCs, `create_api_key`, `save_webhook_endpoint`, `demo-login` | — | M | Integration tests on the isolated stack for each blocked action |
| P0-5 | Bug | Rulebook labels from `review_state === 'active' && is_active`; use the DB state vocabulary; remove the hardcoded dialog facts and the fallback catalogue (show an error instead) | Misleading legal status | `RulebookPage.tsx:158,199,250,272-275,602-610,640,676-688,719`, `lib/api/data.ts:63-88` | Owner OK (UI preference memory) | S | 15 shown as applied on a fresh DB; e2e asserts draft label |
| P0-6 | Bug | Transactional erasure RPC that anonymises immutable rows, deletes storage last | D1/M10 | `account/index.ts`, new migration | — | M | pgTAP: a user with decisions, responses and events is erased; no partial state on failure |
| P0-7 | Debt | Commit D227/D228 with a price entry for the fallback model; flag in the report when the fallback answered; share exhaustion between clients | Data loss risk; cost unknown | `gemini.ts`, `pipeline/cost.ts`, `ProcessingView.tsx` | P0-2 | S | Tests pass; `cost_usd` non-null for both models |

### P1: Required for MVP (creators)

| # | Type | What | Why | Files | Cx | Acceptance |
|---|---|---|---|---|---|---|
| P1-1 | Bug | Evidence grounding in v2: quote must appear in transcript/caption/OCR; frame timestamp must match an attached frame; otherwise downgrade to `unable_to_verify` | Hallucination control | `pipeline/schema-v2.ts`, `pipeline/evaluate.ts` | M | Unit tests with fabricated quotes |
| P1-2 | Bug | Omitted rule → `unable_to_verify`, not `passed`; honour default-warning rules; surface transcription `requires_human_review` | Safety | `evaluate.ts:269-285`, `gemini.ts:437` | S | Tests |
| P1-3 | Bug | Negation-aware Arabic disclosure/claim patterns («غير مدفوع», «لا يعالج», «معدل» in rates) | False negatives | `rules/deterministic.ts:13-67` | S | New eval cases pass |
| P1-4 | Reg | Gemini eval: ≥100 real Arabic ad cases (video/image/text) labelled by a compliance reviewer; run `eval:v2` in CI offline; publish precision/recall per rule | Accuracy claim | `backend/eval/*`, `ci.yml` | L | Stored Gemini result; CI gate |
| P1-5 | Sec | CSP in `vercel.json`; inline script moved out | M5 | `frontend/vercel.json`, `index.html` | S | Header present on production |
| P1-6 | Sec | Auth: email confirmation, ≥10-character passwords + leaked-password check, `secure_password_change` | M9 | `config.toml` + hosted settings | S | Hosted settings recorded |
| P1-7 | Bug | Dashboard scoped to the active workspace; AuditPage/RulePacks use the active org; audit page for lead/viewer or hide it | Data shown in wrong context | `lib/api/data.ts:112`, `AuditPage.tsx`, `RulePacks.tsx` | S | Tests |
| P1-8 | Bug | Remove or wire: org pack switches, role toggles, "company policies checked" line, invented PDF text, `.docx` support | Fake UI | `RulePacks.tsx`, `OrgRolesConfigCard.tsx`, `RuleOutcomes.tsx:281`, `InternalRulesCard.tsx:138-143` | S | No UI control without server effect |
| P1-9 | Debt | Copy review: "every regulator" → "regulators covered: …"; privacy page processor list; training claim versus Gemini tier | Honest marketing | `i18n/*.json` | S | Legal/owner sign-off |
| P1-10 | Ops | Make the Vercel build produce prerendered pages, or drop the prerender claim | SEO/first paint | `scripts/prerender.mjs`, Vercel settings | S | Production `/` has `id="prerender"` |

### P2: Required for pilot customers

| # | Type | What | Why | Cx | Acceptance |
|---|---|---|---|---|---|
| P2-1 | Reg | Legal review and activation of a first sector pack (for example GMedia/Mawthooq with article-level citations), with an identified reviewer (user FK, not free text) | Legal substance | L | Each active rule has official text, article ref, reviewer identity, effective date |
| P2-2 | Sec | M1–M4 fixes + negative pgTAP tests; privilege audit test (`has_function_privilege` for anon) | Authorization integrity | M | Tests |
| P2-3 | Sec | Webhook egress filtering, row claiming; diagnostics platform-only; oracle RPCs check membership; hash share tokens | M6, L1–L4 | M | Tests |
| P2-4 | Debt | CI: start a Supabase stack in CI and run pgTAP + DB integration suites + migrations from scratch | Regression safety | M | CI green with DB jobs |
| P2-5 | Debt | Handler tests for `account`, `ask`, `fix`, `studio`, `api`, `webhooks-deliver`, `internal-rules-draft` | Coverage | M | ≥1 auth + 1 happy path + 1 limit test each |
| P2-6 | Debt | Consolidate the four raw Gemini clients into the shared provider (retry, fallback, classification, metering) | Consistency | M | One client module |
| P2-7 | New | Data retention schedule (media, transcripts, findings, demo data) + processor disclosure | PDPL | M | Cron + documented policy |
| P2-8 | Debt | Regenerate DB types; enable unused-vars checks | Type safety | S | No `as unknown as` for known tables |
| P2-9 | Ops | Release plan rewritten against current master (60 migrations, D226 destructive drop, email + Vault secrets); fix the CLAUDE.md gate to use the isolated stack | Safe release | S | Plan reviewed by owner |

### P3: Production and enterprise readiness

| # | Type | What | Cx |
|---|---|---|---|
| P3-1 | Reg | SAMA/CMA financial pack: legal review, activation, deterministic checks enabled, eval cases | L |
| P3-2 | Reg | Tourism (MT) and SFDA packs, same process | L |
| P3-3 | Sec | MFA (TOTP) required for deciders; SSO (SAML/OIDC) for enterprise | M–L |
| P3-4 | Sec | External penetration test; dependency audit in CI with lockfile for Deno imports; replace `imagescript@1.3.0` | M |
| P3-5 | Ops | Deploy pipeline (preview → promote), migrations applied from CI with approval, backups + tested restore, monitoring/alerting on function errors and AI spend | L |
| P3-6 | New | Audit export packages per promotion (decisions, evidence, rule versions) for regulators | M |
| P3-7 | Debt | Remove the v1 stack (`batches`, `share_links`, `finding_feedback`, `/archive`, v1 analyze path) after a data migration | L |
| P3-8 | Debt | Missing rollbacks for 23 migrations, or a documented baseline snapshot | M |

### P4: Optional improvements

Dark mode · numeric risk score · audio-only ads · file attachments in comments · English rule titles for SA-* · split the >1,000-line components · move ~25 MB of docs media to release assets/LFS · restrict CORS origins · request IDs in logs.

---

## 23. Files potentially safe to remove

Nothing was deleted. Risk refers to the risk of deleting.

| Path | Purpose | Referenced by | Deletion risk |
|---|---|---|---|
| `Nada_Cream_V2_with_audio.mp4` (untracked) | Copy of a sample video | Cleanup report only | None: byte-identical to `frontend/public/sample/nada-cream-v2.mp4` |
| `SALEEM_V2_UPGRADE.md` (untracked) | Owner's V2 brief | `docs/saleem-v2/COMPREHENSIVE_UPGRADE.md` | **Medium**: move into `docs/saleem-v2/` rather than delete |
| `backend/eval/results/eval-2026-10-1*.json` (7) | Old eval snapshots | none | Low (history) |
| `scripts/tts.mjs` | OpenAI TTS fixture generator | none | Low (fixtures already exist) |
| `scripts/clear-demo-sessions.mjs` | Deletes all `demo_sessions` | none | Low to remove; **risky to keep** (unguarded, can target hosted via `backend/.env`) |
| `scripts/run-diagnostics.mjs` | Calls diagnostics | `docs/DECISIONS.md` | Low |
| `scripts/calibrate-probe.mjs`, `verify-extract.mjs`, `make-synthetic-frame.mjs`, `scripts/brand/*` | One-off tools | none | Low |
| `frontend/public/_headers`, `_redirects` | Netlify/Cloudflare config, ignored by Vercel | `RELEASE_PLAN.md §7` | Low, but move the CSP to `vercel.json` first |
| `functions/analyze/deno.json`, `functions/diagnostics/deno.json` | Duplicate import maps | CI uses `analyze/deno.json` | Medium: update CI first |
| `frontend/src/features/rulebook/saudiRulesCatalog.ts` (6,888 lines) | Silent fallback catalogue | `lib/api/data.ts:63-88` | Medium: remove together with the fallback (P0-5) |
| `AuthorityCoveragePanel` export | Unused after the working-tree change | none | None (after commit) |
| i18n namespaces `land2`, `landing` (~123 keys) | Old landing copy | none found (heuristic) | Low: confirm with a grep of dynamic keys |
| Tables `ai_settings`, `eval_cases`, `finding_feedback` | Unused | none in app | Medium: needs a migration and rollback |
| Local branches `hotfix/wizard-video-upload`, `phase-*`, `migrate-*`, `v2/full-run*`, `cleanup-structure`, `feature-audio-and-product-fixes`, `perf-report-latency`, stale local `feature/saleem-v2-completion` | History | `RELEASE_PLAN.md`, `PROGRESS.md` mention the hotfix | Low (all merged or superseded) |
| Foreign worktrees `swarm-*` under `.gemini/antigravity/worktrees/` | Another tool's worktrees | — | Low (remove with `git worktree remove` before deleting branches) |
| `LLM_PROVIDER`/`TRANSCRIPTION_PROVIDER` in local `functions/.env` | Ignored legacy vars | none | None |

---

## 24. Recommended next development step

Do **P0-1** first. It is a read-only check of production (migration list, function versions, secrets and the Vercel production branch), run by you or with your explicit approval. Every other decision depends on whether the live site is currently broken.

Then, in one small branch tested on the isolated stack:

- **P0-2** (metering), **P0-3** (media path) and **P0-5** (rulebook labels);
- with `DEMO_MODE` kept off in production until P0-4 lands.

---

## 25. Final verdict

**NO-GO** for real customers and public release.

The reasons are evidence-based:

- AI cost is unbounded through public paths.
- There is a cross-tenant media read and demo-account takeover.
- The rulebook misstates the legal status of 223 rules.
- No financial or tourism rule is applied.
- AI accuracy has never been measured.
- Account erasure fails.
- The production backend state is unknown.

**CONDITIONAL GO** for supervised investor demos, under three conditions:

- demo AI paths are capped (P0-2) or `DEMO_MODE` is used only with a budget limit;
- rule coverage is presented honestly (12 illustrative creator rules, with sector packs as roadmap);
- the production state is confirmed (P0-1).

The workflow, data model and engineering discipline are a solid base. The missing pieces are mainly regulatory content, verification and hardening, not architecture.
