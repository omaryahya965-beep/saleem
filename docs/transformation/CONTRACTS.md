# Transformation contracts (D229–)

Shared interfaces between the parallel workstreams. Each workstream may implement only what it owns, and must
consume the others' parts exactly as specified here. If a contract has to change, write the change in your
workstream's notes file (`docs/transformation/notes/<stream>.md`) under "Contract change requests". Do not
silently diverge.

Workstreams and file ownership:

| Stream | Owns |
|---|---|
| **AI** (backend AI + engine) | `backend/supabase/functions/_shared/{providers,pipeline,rules,claims,products,media}/**`, `_shared/{ask,fix,studio,clients,http,types}.ts`, the functions `analyze`, `ask`, `fix`, `studio`, `internal-rules-draft`, `diagnostics`, `backend/tests/**` for those, `backend/eval/**` |
| **DB** (database, security, subscriptions) | new files in `backend/supabase/migrations/` + `backend/supabase/rollbacks/`, `backend/supabase/tests/*.test.sql`, `backend/supabase/seed.sql`, `backend/scripts/demo-seed.ts`, the functions `account`, `webhooks-deliver`, `demo-login`, `api`, `cleanup-media`, `review-notify`, and `backend/tests` for those, plus `frontend/src/types/supabase.ts` (regenerated) |
| **RB** (rulebooks) | `frontend/src/features/rulebook/**`, `frontend/src/lib/rules/**` (new), `fetchRulebook` in `frontend/src/lib/api/data.ts`, the route files for `/rules*`, and the i18n module `rb` |
| **WEB** (public website + pricing + auth screens) | `frontend/src/features/{landing,sample,legal,auth}/**`, `frontend/src/components/layout/PublicChrome.tsx`, `frontend/src/lib/api/billing.ts` (new, catalogue reads only), the new public routes (`/pricing`, `/individuals`, `/business`), and the i18n module `web` |
| Later waves | the workspace (nav, dashboards, billing pages), reports/analysis flow, performance, cleanup |

**Iso stack rule.** Only one stream may reset or migrate the isolated stack (`node scripts/isolated-stack.mjs …`) at
a time. In wave 1 that is **DB**. The other streams use unit tests and may *read* from the running isolated stack
(the Vite dev server on their assigned port). They never reset it.

**Never** touch the development stack (project `saleem`, ports 5432x), the hosted project, `git push`, or paid AI
calls.

**Notes, not DECISIONS.md.** Each stream writes its decisions and results to `docs/transformation/notes/<stream>.md`.
The coordinator folds them into `docs/DECISIONS.md`.

---

## C1 — AI usage metering (DB implements, AI consumes)

Both RPCs are **service_role only**: grants revoked from `public`, `anon` and `authenticated`.

```sql
ai_reserve(
  _capability     text,     -- 'analysis' | 'ask' | 'script' | 'correction' | 'voice' | 'image' | 'video'
                            -- | 'rule_draft' | 'rule_test'
  _user           uuid,
  _org            uuid,     -- null for the personal workspace
  _ref            uuid,     -- the user-visible job (submission id, correction job id, studio draft id, rule id…);
                            -- null for one-off calls (ask)
  _units          numeric default 1,
  _demo_daily_cap int     default 40,   -- DEMO_AI_DAILY_LIMIT, applied only to demo sandbox users
  _hourly_cap     int     default 30    -- per user, per capability, new reservations only
) returns jsonb
--   {ok: true,  usage_id: bigint, reused: boolean, remaining: int|null}
--   {ok: false, reason: 'demo_quota'|'quota_exceeded'|'rate_limited'|'plan_feature_missing', limit: int|null}
```

**Atomic.** The check-then-insert runs under `pg_advisory_xact_lock` on the subject (org or user), so concurrent
reservations cannot exceed the limit.

**Idempotent per `(_ref, _capability)`.** If a row with the same ref and capability exists with status
`reserved` or `succeeded`, in the current period, it is returned with `reused = true` and nothing new is counted.
Resumes, browser retries and provider fallbacks of the same job therefore cost the allowance once.

**Limits, in this order:**

1. The plan entitlement for the subject (C4 `plans.limits->>capability`, per calendar month).
2. The existing `org_settings.features.ai_limits` override, applied only when it is *lower*.
3. The demo sandbox shared daily cap (`is_demo_sandbox_user`).
4. The hourly cap.

```sql
ai_settle(
  _usage_id     bigint,
  _status       text,      -- 'succeeded' | 'failed' | 'released'
  _provider     text,      -- e.g. 'gemini' | 'openai' | 'deterministic' | 'template'; null when no provider ran
  _model        text,
  _attempts     int,
  _fallback     boolean,   -- true when a provider/model other than the first in the chain answered
  _failure      text,      -- error class of the last failure, null on success
  _duration_ms  int,
  _tokens       jsonb,     -- {input, output, cached, thinking}
  _cost_usd     numeric,   -- null when the price is unknown (never 0 for unknown)
  _trace        jsonb      -- [{provider, model, ok, failure, duration_ms}]
) returns void
```

How the statuses count:

| Status | Counts against the allowance? | Kept? |
|---|---|---|
| `reserved`, `succeeded` | Yes | — |
| `failed` | No | Yes, for cost and diagnostics: provider consumption is still accounted |
| `released` | No | Means no provider work happened |

`ai_usage` gains these columns:

- `status text not null default 'succeeded'`; existing rows are treated as succeeded
- `attempts int`, `fallback boolean`, `failure text`, `duration_ms int`, `tokens jsonb`, `trace jsonb`
- `settled_at timestamptz`

The capability check constraint is widened to the list above.

The existing read paths `ai_allowance(...)` and `my_usage()` must keep working and must count the same way.

## C2 — Analysis outcome columns (DB adds, AI writes, the reports wave reads)

| Table | Change |
|---|---|
| `findings` | add `evidence_status text null check in ('verified','unverified','model_visual','not_applicable')` |
| `findings` | add `advisory boolean not null default false` |
| `rule_checks.outcome` | widen the check to `'passed','failed','not_applicable','unable_to_verify','not_evaluated','needs_human_review'` |
| `analysis_runs` | add `provider_trace jsonb null` and `fallback_used boolean not null default false` |
| `transcripts` | add `requires_human_review boolean not null default false` and `uncertain_segments int null` |

What each `evidence_status` value means:

| Value | Meaning |
|---|---|
| `verified` | The quoted text was found (after Arabic normalisation) in the caption, post text, transcript, OCR or PDF text, and any timestamp is inside the media duration and matches an attached frame or segment |
| `unverified` | The quote was not found. The finding is downgraded: a violation becomes a warning, `needs_human_review` |
| `model_visual` | A visual observation tied to an attached frame; it is the model's interpretation, shown as such |
| `not_applicable` | A deterministic finding, a document request, etc. |

## C3 — Rule lifecycle (DB data + SQL function, AI engine, RB frontend mirror)

`rules.review_state` gains `'advisory'`. The full set is `draft`, `legal_review`, `advisory`, `active`,
`archived`.

The canonical *effective status* is computed identically in three places:

- SQL: `public.rule_effective_status(_review_state text, _is_active boolean, _legal_status text, _pack text)
  returns text`, immutable
- Engine: `_shared/rules/status.ts`
- Frontend: `frontend/src/lib/rules/status.ts`

| Effective status | Condition | Evaluated by the engine? | Findings |
|---|---|---|---|
| `inactive` | `is_active = false` | no | — |
| `archived` | review_state archived | no | — |
| `draft` | review_state draft | no | — |
| `legal_review` | review_state legal_review | no | — |
| `system` | active and pack in the system packs (`saleem-system`, the INTERNAL authority) | yes | normal |
| `applied_illustrative` | active and `legal_status = 'illustrative_pending_review'` | yes | normal, labelled "illustrative, pending legal review" |
| `applied` | active and `legal_status = 'legally_reviewed'` | yes | normal |
| `advisory` | review_state advisory (technically evaluable, **not legally reviewed**) | yes | **always `advisory = true`, capped at `warning`, never `violation`** |

**Rule rows are never flipped to `active` to raise coverage.** DB decides which existing draft rules qualify for
`advisory`, by explicit criteria, and documents the list. The criteria:

- the rule has an official source on a government domain;
- it has official text or a verified mapping;
- its check_mode is content or hybrid (machine-evaluable).

The engine treats `advisory` like an active rule for selection, but caps and labels its findings.

`rulebook_coverage()` (SQL, granted to anon) returns, per authority and sector, the counts by effective status for
the active rulebook version. Every coverage number shown in any UI comes from it, or from the same function
applied client-side to the same rows.

## C4 — Subscriptions (DB implements, WEB reads the catalogue, a later wave builds the account pages)

### Business model (coordinator decision, D231)

Prices are SAR, excluding 15% VAT. Yearly billing is 10 × the monthly price.

| id | audience | name_ar | name_en | monthly | yearly | seats | analysis/mo | ask/mo | script/mo | correction/mo | notable features |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `free` | individual | مجاني | Free | 0 | 0 | 1 | 5 | 20 | 3 | 3 | text/image/video/PDF checks, reports |
| `creator` | individual | صانع محتوى | Creator | 89 | 890 | 1 | 60 | 200 | 30 | 30 | + SALEEM Fix, AI Studio, full history |
| `creator_pro` | individual | احترافي | Pro | 229 | 2,290 | 1 | 200 | 600 | 100 | 100 | + priority processing, version comparison exports |
| `team` | business | فريق | Team | 1,190 | 11,900 | 5 | 300 | 500 | 100 | 100 | review & approval workflow, company rules, 2 partner links |
| `business` | business | أعمال | Business | 3,490 | 34,900 | 20 | 1,500 | 2,000 | 400 | 400 | + partners unlimited, API & webhooks, analytics, risk acceptance, audit export |
| `enterprise` | business | مؤسسات | Enterprise | contact | contact | custom | custom | custom | custom | custom | + dedicated rule packs, SLA (contact sales, no checkout) |

The legacy `agency` row is kept for compatibility. It is not public and maps to `business` entitlements.

**Trials and existing accounts:**

- A new organisation starts on `team` with status `trialing` for 14 days (simulated).
- Existing organisations without a subscription are treated as `team` active.
- Personal users default to `free`.

**Demo sandbox:**

- The sandbox org is on `business` (active, simulated).
- The individual demo is on `creator`.
- The daily lifecycle job resets sandbox subscriptions to these, so one visitor's simulated cancel never breaks the
  next visitor's demo.

### Data model

`plans` gets these new columns:

- `audience text`, `price_monthly_sar numeric null`, `price_yearly_sar numeric null`
- `seats int null`, `limits jsonb`, `features jsonb`
- `is_public boolean`, `contact_sales boolean`
- `tagline_ar`, `tagline_en`

The existing columns stay.

`subscriptions` (exactly one of `user_id` / `org_id` is set; at most one live subscription per subject):

- `id`, `user_id`, `org_id`, `plan_id → plans`
- `status in ('trialing','active','past_due','canceled','expired')`
- `interval in ('month','year')`
- `current_period_start`, `current_period_end`, `cancel_at_period_end`, `trial_ends_at`
- `simulated boolean not null default true`, `created_at`, `updated_at`

`billing_events`:

- `id`, `subscription_id`, `kind in ('checkout','upgrade','downgrade','renewal','cancel','resume')`
- `amount_sar`, `vat_sar`, `total_sar`, `currency 'SAR'`
- `status 'simulated_paid'|'simulated_void'`, `invoice_no`, `created_at`, `meta jsonb`

There are no card fields anywhere. RLS: the owner of a personal subscription, or org owner/admin
(`manage_settings`), reads; writes happen only through the RPCs.

### RPCs

| RPC | Purpose |
|---|---|
| `plan_catalog()` → setof public plans | anon + authenticated |
| `my_subscription(_org uuid default null)` → jsonb `{plan, subscription, entitlements, usage:{capability:{used,limit}}, can_manage}` | Any member can read their org's plan name and usage; `can_manage` is true only for owner/admin |
| `simulate_checkout(_plan text, _interval text, _org uuid default null)` → jsonb `{subscription, invoice}` | Personal: self. Org: `manage_settings`. Refuses `enterprise` / `contact_sales` and non-public plans. Computes VAT 15%. Writes a `billing_events` row with `status 'simulated_paid'`. Upgrades apply immediately; downgrades apply at period end (`meta.scheduled_plan`) |
| `simulate_cancel(_org uuid default null)` / `simulate_resume(_org uuid default null)` | Same permissions |
| `billing_history(_org uuid default null)` | Same read permissions |

Entitlements are enforced server-side through `ai_reserve` (C1) and through `plan_allows(_org uuid, _feature text)`,
used where a feature is gated (API keys, webhooks, analytics, partner link count). The demo sandbox is on
`business`, so nothing in the demo regresses.

## C5 — Security fixes (DB owns unless noted)

These are targeted fixes with no extra friction for the demo:

- **Media paths.** `submissions.file_path`, `audio_path` and `thumbnail_path` must start with
  `<auth.uid()>/<new.id>/`, enforced on insert and update. AI also adds a prefix check in `analyze` before any
  service-role download.
- **Create-ad side door.** The `submissions` insert trigger, when it auto-creates an org promotion, requires a role
  with `create_promotion` (or the partner path).
- **Version delete.** Direct `DELETE` on `submissions` is revoked from clients. Drafts are deleted through an RPC
  that keeps the existing UI behaviour.
- **Risk acceptor.** `can_accept_risk` is cleared on role change, and `decide_risk` re-checks the role and the
  feature.
- **Co-owners.** Non-owners cannot demote or remove an owner.
- **Demo personas** (emails `@demo.saleem.app` / members of `demo_sandbox_orgs`):
  - email, password and account deletion changes are refused server-side (trigger on `auth.users` + the
    `account` function);
  - personas cannot be removed from, or have their role changed in, the sandbox;
  - sandbox API keys expire within 24 h.

  Everything content-related keeps working.
- **Sandbox content.** Content that visitors create in the sandbox org (not the seeded data) is purged after 24 h
  by the daily lifecycle job.
- **Webhooks.** Destinations resolving to private, loopback, link-local or metadata addresses are refused.
  Redirects are not followed. Response bodies are not stored.
- **Account deletion** is transactional. Immutable review rows are anonymised (actor kept as a tombstone), not
  deleted. Storage is removed last.
- **diagnostics** (AI) returns platform-wide totals only to platform admins; org admins get their own org's
  totals.

## C6 — Frontend rule status (RB)

`frontend/src/lib/rules/status.ts` exports:

- `effectiveStatus(rule)`, implementing the C3 table;
- `isEvaluated(status)`;
- `statusTone(status)`;
- labels from the i18n module `rb`.

Every rulebook surface uses it. No other code decides whether a rule is in force.

## Design direction (all frontend streams, D232)

- **Keep the brand.** Logo (`components/brand/*`), the forest/cream/gold public palette and the paper/card/green
  app tokens in `frontend/src/styles.css`, IBM Plex Sans Arabic (body) and Noto Naskh Arabic (display). No new
  colours unless they become tokens.
- **One idea per screen.** Lead with the user's job, then the next action; details are behind progressive
  disclosure (tabs, "details" expanders, secondary pages).
- **Visual discipline.** No decorative gradients, no stat-card walls, no invented numbers. Every number on screen
  comes from a query, and every empty state explains the first step.
- **Public website:**
  - `/` — what SALEEM is, the problem, three-step "how it works", individuals vs. businesses, honest regulatory
    coverage (live counts from C3), pricing teaser, try-the-demo CTA;
  - `/individuals`, `/business`, `/pricing`, `/rules`, `/sample`, `/login`, `/signup`;
  - header: الأفراد · الشركات · الأسعار · الأنظمة · [تسجيل الدخول] · [جرّب العرض].
- **Copy.** Arabic-first natural product language; English is a faithful translation, not machine-literal. Never
  claim regulator approval, accuracy rates, customers or partners.
- **Quality.** Accessible: labels, focus rings, `aria-*`, logical CSS properties only (RTL/LTR), mobile first.
