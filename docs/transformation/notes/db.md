# DB stream notes (wave 1)

Status: **done** (2026-11-29). Started by the DB stream agent; finished sequentially by the coordinator after the agent runs were stopped.

## Migrations added

| Migration | Purpose | Rollback | Verified |
|---|---|---|---|
| `20261129100000_v2_analysis_outcomes` | C2: `findings.evidence_status`, `findings.advisory`, widened `rule_checks.outcome`, `analysis_runs.provider_trace/fallback_used`, `transcripts.requires_human_review/uncertain_segments` | yes | yes |
| `20261129110000_v2_subscriptions` | C4: plans columns + seed, `subscriptions`, `billing_events`, entitlement resolution, simulated billing RPCs, trial trigger, `create_organization`, gating (`org_feature`, API keys, webhooks, partner links), daily `billing_lifecycle` + demo reset | yes | yes |
| `20261129120000_v2_ai_metering` | C1: `ai_usage` columns, `ai_reserve`/`ai_settle`, counting helpers, stale-reservation release, `ai_allowance` (membership-checked), `my_usage`, `demo_ai_runs_today` | yes | yes |
| `20261129130000_v2_rule_lifecycle` | C3: `advisory` state, `rule_effective_status()`, `citation_scope`, source metadata fixes, official texts as provenance, advisory selection, `rulebook_coverage()`, `authority_coverage()` | yes | yes |
| `20261129140000_v2_security` | C5: media paths (insert/update trigger), entitlement-based version quota, create-ad side door, client DELETE on submissions revoked (`delete_draft_version`), risk acceptor, co-owners, demo persona protection on `auth.users` (+ `demo_unlock_auth` for the seed), sandbox visitor-content purge (cron `saleem-demo-purge`), webhook destination check + atomic claiming, transactional `delete_account_data`, oracle membership checks, anon revokes | yes | yes |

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

Advisory rule list (isolated stack, published rulebook):

- **SAMA (25):** SA-BANK-022, SAMA-ADV-01, -02, -03-1…-03-9, -04, -05-1…-05-5, -05-8, -06, -07, -08, -09, -10, -13
- **CMA (20):** CMA-CMI-33-BENEFIT, -33-FAIR, -35-RETAIL, -A51-PAST, -A51-RISK, SA-CMA-004, -008, -011…-018, -023, -024, -026, -027, -028

## C4 — subscriptions (done, live on the isolated stack; demo seed update pending)

## C5 — security (done)

| Finding (audit) | Fix | Test |
|---|---|---|
| H2 client-chosen media path | trigger `submissions_media_paths` (insert + update) + analyze prefix check (AI stream) | p20 §1, ai-chain |
| M1 create-ad side door | an auto-created org promotion needs `create_promotion` | p20 §3 |
| M2 version hard delete | client DELETE revoked; `delete_draft_version` RPC (no frontend code deleted versions directly) | p20 §4 |
| M3 risk acceptor after a role change | flag cleared on role change; `decide_risk` re-checks role + feature | p20 §5 |
| M4 admin vs co-owner | non-owners cannot demote or remove an owner | p20 §6 |
| H3 demo persona takeover | `protect_demo_auth` refuses email/password/delete on personas; sandbox role/membership changes refused (`code:demo_protected`); `account` refuses personas; sandbox API keys ≤ 24 h | p20 §7, workflows.test |
| M8 shared sandbox content | visitor content purged after 24 h (cron `saleem-demo-purge`) | p20 §8 |
| M6 webhook SSRF + double send | `webhook_url_allowed` at save; `webhooks-deliver` re-checks DNS before each send (`_shared/egress.ts`), no redirects, no stored bodies; `webhook_claim` SKIP LOCKED | p20 §9, egress.test |
| D1/M10 account erasure | `delete_account_data` (one transaction, tombstones) + `_shared/erasure.ts` (storage last); `account` rewritten | p20 §10 |
| L1/L2/D3 oracles, anon helpers | membership checks; explicit anon revokes | p20 §11 |
| demo-login 1,000-user page, constant salt | `demo_user_id` lookup; expired ephemeral users erased (not banned); `DEMO_IP_SALT` required on hosted projects | demo-login.test |

## Contract deviations / notes for other streams

- `subscriptions` has two extra columns `scheduled_plan_id`, `scheduled_interval` (the downgrade is also in `billing_events.meta.scheduled_plan`).
- `authority_coverage()` gains a column `advisory_rules` (and `packs[].advisory`); existing columns unchanged.
- `rulebook_coverage()` returns long format `(authority, sector, effective_status, rules)`; sector = rule `applicability.sectors`, else pack `default_sectors`, else `general`; multi-sector rules count once per sector.
- `rules.citation_scope` (generated: `article` | `document` | `homepage`).
- System packs for `rule_effective_status`: `sa-system` (the actual INTERNAL pack) and `saleem-system`.
- `recommend_authorities()` is status-independent by design (it recommends authorities to consider, not rules), so it is unchanged.


## Rollbacks (verified 2026-11-29)

`backend/supabase/rollbacks/<migration>.down.sql` exists for all five new migrations. They were generated with
`scripts/rollback-from-catalog.mjs`, plus manual sections for what a catalog diff cannot see:

- advisory rules → draft (the old engine would apply them);
- cron unschedules;
- `ai_usage.provider` NOT NULL;
- the new plan rows;
- drop order: `billing_events` before `subscriptions`, the row-type functions, the `auth.users` trigger, and the changed
  return type of `authority_coverage()`;
- the submissions DELETE grant.

**Verification:** start from the base (master + `20261129100000`), apply the four migrations, apply the rollbacks
newest first, then diff `pg_dump --schema-only`. Only three check constraints differ: they are restored as
`NOT VALID` (the generator's deliberate pattern; same check).

## Types

`node scripts/gen-db-types.mjs` regenerates `frontend/src/types/supabase.ts` from the isolated stack.

- Every RPC argument accepts `null` (the functions are not STRICT).
- Every table and function is typed.
- Frontend tsc is clean after two call-site fixes: `updateRule` takes the `Update` type, and saved-view filters are
  `NonNullable<Json>`.

## Demo seed

- Personas are looked up by email (`demo_user_id`), and `demo_unlock_auth` runs before the seed's own password reset.
- The approval journey responds to the open (advisory) findings before approving, as a reviewer must.
- `DEMO_ANALYZE=1 ISO_TEST_PROVIDER=1` seed on a fresh reset: 4 analyses done; the journey ends in changes /
  approved / pending.

## Test results (isolated stack, 2026-11-29)

| Suite | Result |
|---|---|
| pgTAP (`node scripts/isolated-stack.mjs test`) | **31 files, 283 tests, PASS** |
| DB integration (`rbac`, `workflows`, `isolation`, `demo-login`, with `SUPABASE_LOCAL_FUNCTIONS=1`) | **31 passed, 1 skipped** |

Three integration tests were updated for intended behaviour changes:

- analytics needs the Business plan (asserted, then a simulated checkout);
- approval needs reviewer responses on advisory findings;
- demo personas' roles are protected (asserted; the role change and its audit are tested on a non-persona member).

## Frontend impact (workspace and reports waves)

- New codes to handle:
  - `code:demo_protected`
  - `code:plan_feature_missing` / `code:feature_off` (plan gating: analytics, API keys, webhooks, partner links)
  - `code:transfer_ownership_first`
- Approval needs a reviewer response on every open finding, advisory ones included. Make "acknowledge advisory
  finding" one click in the review UI.

## Production migration inventory (local, after `20261120110000_v2_saleem_fix`)

| Migration | Branch |
|---|---|
| 20261121100000 … 20261122110000 (10 files) | already on master (pushed 2026-11-24) |
| 20261124090000_v2_fk_indexes, 20261124100000_v2_drop_unused_functions | already on master |
| 20261129100000 … 20261129140000 (5 files) | **new in this branch** |

Whether any of the master migrations are applied in production is **unverified** (no hosted access in this session).
