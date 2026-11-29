# Final polish: parallel execution contract (D245+)

Spec: the owner's "Final Prototype Transformation, Regulatory Verification & Live AI Integration" brief and the
"Parallel multi-agent execution" override (2026-11-29), both relayed by the coordinator in each agent's brief.
Earlier contracts (`CONTRACTS.md` C1–C6) still hold. D219/D221 (keep the dashboards) are **superseded**: the owner
now asks for a redesign.

## 1. One working tree, strict ownership

C: has about 1 GB free, so there are no per-agent worktrees (each would need its own `node_modules`). Everyone works
in `feat/prototype-transformation` and edits **only the files they own**. Need a change in someone else's file? Ask
the coordinator (in your final report or progress note), do not edit it.

| Stream | Owns |
|---|---|
| **FE** product design | `frontend/src/features/{personal,org,enterprise,landing,public,auth,fix,studio,settings,archive,collab,submissions,review,roles,products,promotions,sample,share,verify,legal,compliance-log,admin}/**`, `frontend/src/components/**`, `frontend/src/routes/**` except `routes/_app/rules*.tsx`, `routes/_app/billing.tsx`, `routes/_app/pricing.tsx`; i18n modules `web`, `me`, `work`; `frontend/src/styles.css` |
| **REG** lead (catalogue, schema, script, deep links) | `frontend/src/features/rulebook/**`, `frontend/src/lib/rules/**`, `routes/_app/rules*.tsx`, i18n module `rb`; rule-reference rendering inside `frontend/src/features/reports/**` (rule links only); migrations `20261130100000_*` (schema) and `20261130130000_*` (data); `scripts/check-regulatory-sources.mjs`; `docs/transformation/regsrc/general.json`; `SALEEM_REGULATORY_SOURCE_VERIFICATION.md`; `docs/transformation/notes/reg.md` |
| **REG-FIN** financial batch | `docs/transformation/regsrc/financial.json`, `docs/transformation/notes/reg-fin.md` (research only; no code, no migrations) |
| **AI** | `backend/supabase/functions/_shared/providers/**`, `_shared/pipeline/{cost,grounding,citations,evaluate,schema,schema-v2,context}.ts`, `_shared/usage.ts`, functions `analyze`, `ask`, `fix`, `studio`, `internal-rules-draft`, `diagnostics`; `backend/eval/**`; `backend/tests/ai-*.test.ts` and new AI tests; migration `20261130120000_*`; i18n module `engine`; `SALEEM_LIVE_AI_VERIFICATION.md`, `SALEEM_AI_ARCHITECTURE.md`, `docs/transformation/notes/ai.md` |
| **BE** subscriptions | migration `20261130110000_*`; new pgTAP files `backend/supabase/tests/p22_*`…; `frontend/src/features/{billing,pricing}/**`, `routes/_app/{billing,pricing}.tsx`, `frontend/src/lib/api/billing.ts`, i18n module `billing`; functions `account`, `api`, `webhooks-deliver`; `SALEEM_BUSINESS_MODEL.md`; `docs/transformation/notes/be.md` |
| **QA** (added) | `frontend/e2e/**`, Playwright config, `scripts/e2e-iso.mjs`, `scripts/qa-*.mjs`, `frontend/src/features/reports/**` except rule links (REG), `docs/transformation/notes/qa.md` |
| **PERF** (added) | `frontend/vite.config.*`, `frontend/src/main.tsx`, `frontend/src/router.tsx`, `frontend/src/i18n/{index.tsx,modules.ts}`, query-client config, `frontend/src/lib/api/*` except `billing.ts` (perf-only), `scripts/perf-*.mjs`, migration `20261130140000_*`, `SALEEM_PERFORMANCE_REPORT.md`, `docs/transformation/notes/perf.md` |
| **Coordinator** | everything else: `ar.json`/`en.json`, `i18n/modules.ts`, `router.tsx`, `routeTree.gen.ts`, `lib/api/*` (except billing), generated types, `seed.sql`, demo seed, `scripts/isolated-stack.mjs`, progress/final reports, `docs/DECISIONS.md` |

Shared file needed (e.g. a new key in `ar.json`, regenerated DB types, a new route)? Put it in your own module or ask.
`routeTree.gen.ts` regenerates on its own when a route file is added; do not hand-edit it.

## 2. Git

- `git add <your files>` only. Never `git add -A`/`.`, `stash`, `reset`, `checkout -- <file>`, `restore`, `rebase`,
  `commit --amend`, `push`, or branch switches.
- If `index.lock` exists, wait a few seconds and retry (another agent is committing). Do not delete it.
- Commit message: `<stream>: <what>` and end with the attribution line
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Before each commit: `git diff --cached | grep -E "sk-proj|sk-[A-Za-z0-9]{20}|AIza"` must print nothing.

## 3. Machine resources (Windows, 16 GB RAM, often < 1 GB free commit memory)

**Heavy operations** need the lock: production build, `tsc` on the whole frontend, `npm run lint`, full vitest
suites, Playwright, `vite` dev/preview servers, Docker/Supabase commands, browser automation.

- Acquire: `mkdir .iso/heavy.lock` (atomic; fails if held). Write your stream name into `.iso/heavy.lock/owner`.
- Release: `rm -rf .iso/heavy.lock` as soon as done, even on failure.
- Before acquiring, check free commit memory:
  `powershell -c "[int]((Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory/1024)"`. Below 1500 MB: do
  light work instead and retry later.
- Always: `--maxWorkers=1` for vitest, `RAYON_NUM_THREADS=2` for builds. Stop every server or browser you start.
- Never stop processes you did not start. The owner's dev server (port 3000) and dev Supabase stack (5432x) stay
  up. Never write to the dev database.

Light work needs no lock: reading code, web research, editing files, single-file vitest runs, `deno check` of one
function, `npx prettier` on your files.

## 4. Isolated stack (ports 5442x, frontend preview on 3200)

The coordinator starts, resets and stops it. Agents may use it (lock held) through
`node scripts/isolated-stack.mjs run -- <cmd>`, and may apply their **own new migration** to it with the lock held.
They never `reset` or `stop` it. pgTAP: `node scripts/isolated-stack.mjs test` (lock).

## 5. Migrations

| Number | Stream | Purpose |
|---|---|---|
| `20261130100000` | REG | rule source-verification schema (additive) |
| `20261130110000` | BE | seat limits, concurrent-invite protection, entitlement fixes |
| `20261130120000` | AI | only if AI needs schema (e.g. execution lock); otherwise unused |
| `20261130130000` | REG | rule source data (generated from `docs/transformation/regsrc/*.json`) |

Each migration: additive, with `backend/supabase/rollbacks/<name>.down.sql`, and a pgTAP file.

## 6. Regulatory inventory format (REG and REG-FIN)

`docs/transformation/regsrc/<batch>.json` is an array with one object per rule (every rule in the published
rulebook, including draft, advisory, archived and system rules):

```json
{
  "code": "SAMA-ADV-01",
  "authority": "SAMA",
  "title_ar": "…",
  "original_url": "https://…",
  "verified_url": "https://… or null",
  "source_title": "official document title or null",
  "article_ref": "Article 4(2) or null",
  "document_page": 7,
  "effective_date": "YYYY-MM-DD or null",
  "link_status": "ok | redirect | broken_404 | forbidden_403 | gone_410 | server_error | dns_failure | timeout | bot_blocked | soft_404 | generic_homepage | not_checked",
  "verification": "direct_article_verified | official_document_article_unconfirmed | official_source_verified | relevant_incomplete | source_mismatch | source_unavailable | manual_review_required | outdated_superseded | broken_link | internal_system_check",
  "legal_review": "pending",
  "evidence": "what was actually read: URL + article/page + a short quote (≤ 25 words), or why it could not be read",
  "notes": "mismatches, omitted exceptions, applicability problems",
  "action": "kept | corrected | flagged",
  "advisory_eligible": false
}
```

Rules: never invent a URL, article number, page or quote; record only what was actually opened and read. A working
link is not proof of relevance. A bot-blocked page is `bot_blocked`, not `broken_404`. Source verification never
changes `review_state` or activates a rule.

## 7. Live AI budget

Only the AI stream makes paid provider calls, and only after the coordinator relays an owner-approved budget. All
live calls go through one budget controller (a single script with a hard USD and request cap, recording every
attempt). Keys stay in the git-ignored `backend/supabase/functions/.env`; never print them.

## 8. Reporting

Each stream keeps `docs/transformation/notes/<stream>.md` current (done, files, commits, tests run with results,
blockers, integration needs). The coordinator updates `SALEEM_TRANSFORMATION_PROGRESS.md`.

## 9. Owner UI/UX override: full redesign pass (2026-11-29, D249)

The owner wants **real redesigns** (new structure, layout, journeys, hierarchy, simpler content), not restyling,
of: the authenticated Rules page, the New Ad flow, the results page, the individual account, the organisation
account, the login page and the pricing page (creator plan becomes **59 SAR/month**; free CTA → login/demo entry,
paid CTAs → paid-plan flow). Fresh screenshots after implementation. Earlier "keep the layout" decisions are void.

Ownership for this pass (replaces §1 where they overlap):

| Stream | Owns |
|---|---|
| **FE** (org + shell) | `frontend/src/components/**` (app shell: sidebar, header, mobile nav, workspace/account switcher, for **both** account types), `features/{org,enterprise (except AskPage.tsx),review,roles,collab,submissions/DashboardPage.tsx,settings,admin,products,promotions,compliance-log,share,verify,legal,sample,landing,public}/**`, routes not listed below, i18n `work`, `web` |
| **CREATOR** (individual) | `features/personal/**`, `features/fix/**`, `features/studio/**`, `features/enterprise/AskPage.tsx`, `features/archive/**`, i18n `me` |
| **FLOW** (new ad + results) | `features/submissions/{NewCheckPage.tsx,wizard.ts}`, `routes/_app/new.tsx`, `features/reports/**` (including rule references, using REG's `lib/rules` link helpers), `routes/_app/checks*.tsx`, i18n `flow` (and `engine` for existing report strings) |
| **ENTRY** (ex-BE: login + pricing) | `features/auth/**`, `routes/_app/{login,signup,welcome,forgot-password,reset-password}.tsx`, `features/{billing,pricing}/**`, `routes/_app/{billing,pricing}.tsx`, `lib/api/billing.ts`, i18n `billing`, migration `20261130150000_*` (price ladder), `SALEEM_BUSINESS_MODEL.md` |
| **REG** | unchanged (rulebook, `lib/rules`, rule migrations, script, verification report) + the authenticated Rules page redesign |
| **QA**, **PERF** | paused; resume after the redesign lands (QA no longer owns `features/reports`) |

Design principles for every stream: Arabic-first RTL with correct English LTR; the existing logo, brand colours and
design tokens (`styles.css`, `components/ui`) stay; one obvious primary action per screen; progressive disclosure
(details collapsed, never deleted when they carry legal or evidential meaning); no fabricated numbers; no
enterprise concepts in the creator experience; every demo persona keeps working. Shared UI primitives in
`components/ui` are FE's: other streams compose them or keep new primitives inside their own feature folder.
