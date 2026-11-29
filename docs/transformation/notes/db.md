# DB stream notes (wave 1)

Status: **in progress**. This file is updated as each deliverable lands (survives interruptions).

## Migrations added

| Migration | Purpose | Rollback | Verified |
|---|---|---|---|
| `20261129100000_v2_analysis_outcomes` | C2: `findings.evidence_status`, `findings.advisory`, widened `rule_checks.outcome`, `analysis_runs.provider_trace/fallback_used`, `transcripts.requires_human_review/uncertain_segments` | written | pending |
| `20261129110000_v2_subscriptions` | C4: plans columns + seed, `subscriptions`, `billing_events`, entitlement resolution, simulated billing RPCs, trial trigger, `create_organization`, gating (`org_feature`, API keys, webhooks, partner links), daily `billing_lifecycle` + demo reset | pending | pending |
| `20261129120000_v2_ai_metering` | C1: `ai_usage` columns, `ai_reserve`/`ai_settle`, counting helpers, stale-reservation release, `ai_allowance` (membership-checked), `my_usage`, `demo_ai_runs_today` | pending | pending |
| `20261129130000_v2_rule_lifecycle` | C3: `advisory` state, `rule_effective_status()`, `citation_scope`, source metadata fixes, official texts as provenance, advisory selection, `rulebook_coverage()`, `authority_coverage()` | pending | pending |
| `20261129140000_v2_security` | C5 (in progress) | pending | pending |

## C1 — metering (done, live on the isolated stack)

- `ai_reserve(_capability, _user, _org, _ref, _units=1, _demo_daily_cap=40, _hourly_cap=30)` → `{ok, usage_id, reused, remaining}` or `{ok:false, reason, limit}`. Service role only.
- Serialised per subject with `pg_advisory_xact_lock(hashtext('ai_reserve'), hashtext(org|user))`; the demo cap takes a second shared lock.
- Reuse: same `(ref_id, capability)` with status reserved/succeeded in the current calendar month.
- Limit order: plan (`plans.limits`, JSON null = no cap, missing = 0 → `plan_feature_missing`), org `ai_limits` override only when lower, demo cap (all `ai_usage` reserved/succeeded rows of demo users in 24 h), hourly cap (rows of any status for the user and capability in the last hour).
- `ai_settle`: reserved → succeeded/failed/released; failed/released → succeeded allowed (a retry that worked); succeeded is final. Unknown cost stays null.
- `ai_release_stale()` (cron `saleem-ai-stale`, every 15 min) marks reservations older than 30 min `failed` / `abandoned`.
- Concurrency evidence: 20 parallel sessions (inside the DB container) reserving `analysis` for a free-plan user (limit 5) → exactly 5 `true`, 15 `false`, 5 rows.
- `ai_allowance` keeps its keys (+ `plan`), counts like `ai_reserve`, and refuses (`code:forbidden`) another user's personal usage or an org the caller is not an active member of. `my_usage` keeps its keys; `monthly_checks` = personal analysis limit, `used` = personal analysis usage, `orgs_allowed` = true.

## C2 — done (columns only; see migration).

## C3 — rule lifecycle (done, live on the isolated stack)

Counts in the published rulebook `2026.11-v2`, re-verified on the isolated stack:

| | before | after |
|---|---|---|
| total | 238 | 238 |
| active (all illustrative/system) | 15 | 15 |
| advisory | — | 45 (SAMA 25, CMA 20) |
| draft | 219 | 174 |
| archived | 4 (MOHU) | 4 |
| `is_active` | 238 | 238 |

Advisory criteria (all must hold; applied as one SQL statement, not a hand list): (a) source on `*.gov.sa`; (b) official Arabic text, or canonical side of a mapping verified against the official texts; (c) machine-evaluable (`check_mode` content/hybrid, or v2 rules without check_mode: `check_kind` llm/deterministic/hybrid); (d) not a verified duplicate of a rule that has the official text.

Official texts: reused verbatim from the reverted batch `c63b99d` (56 draft rules + COM-01), without its reviewer of record; `legal_reviewed_by/at` stay null, `legal_status` stays `illustrative_pending_review`. 11 of the 56 are workflow/document rules and stay draft with the text as provenance (CMA-CMI-33-APPROVAL, SA-CMA-005/007/009/019, SAMA-ADV-11/12/14/15/16/17).

Tourism (MT), MC e-commerce/claims and GMedia: **no draft rule qualifies** — none has an official text or a verified mapping. Remaining work: open the official texts (MT tourism regulations on uqn.gov.sa, MC e-commerce law on laws.boe.gov.sa, GMedia content controls) and record them; then the same criteria apply.

(Advisory list per authority: see section "Advisory rule list" below, filled at the end.)

## C4 — subscriptions (done, live on the isolated stack; demo seed update pending)

## C5 — security (in progress)

## Contract deviations / notes for other streams

- `subscriptions` has two extra columns `scheduled_plan_id`, `scheduled_interval` (the downgrade is also in `billing_events.meta.scheduled_plan`).
- `authority_coverage()` gains a column `advisory_rules` (and `packs[].advisory`); existing columns unchanged.
- `rulebook_coverage()` returns long format `(authority, sector, effective_status, rules)`; sector = rule `applicability.sectors`, else pack `default_sectors`, else `general`; multi-sector rules count once per sector.
- `rules.citation_scope` (generated: `article` | `document` | `homepage`).
- System packs for `rule_effective_status`: `sa-system` (the actual INTERNAL pack) and `saleem-system`.
- `recommend_authorities()` is status-independent by design (it recommends authorities to consider, not rules), so it is unchanged.
