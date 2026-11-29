# SALEEM business model (prototype)

> **Status.** These are proposed assumptions for investor demonstrations and owner review (D231).
>
> - No price, segment or allowance below has been validated with customers.
> - No market research was carried out or is implied.
> - All payments in the product are **simulated**.

## 1. Customer segments

| Segment | Job to be done | Plan family |
|---|---|---|
| Content creators and influencers | Check a sponsored post before publishing (disclosure, Mawthooq licence, claims, AI disclosure); fix it quickly | Individual |
| Freelance marketers and small businesses | Same, plus several ads a month and correction/script tools | Individual (Pro) |
| Marketing agencies | Submit client ads through partner links, review loops with the brand, keep an audit trail | Business (Team / Business) |
| Corporate marketing and compliance teams (finance, tourism, retail) | Role-based review and approval, company policies on top of regulations, integration and audit export | Business / Enterprise |
| Large or regulated organisations | Dedicated rule packs, SLA, custom limits | Enterprise (contract) |

## 2. Plans

Prices are in SAR, **excluding 15% VAT**. Yearly billing = 10 × the monthly price (two months free, ≈ 17 % off) on
every paid plan. Ladder of 2026-11-29 (owner redesign §7, migration `20261130150000_v2_price_ladder`): the creator /
individual paid entry plan is **59 SAR a month** (was 89) and the rest of the ladder was rebalanced around it.

| Plan | Family | Monthly | Yearly | Seats | Ad checks / month | Ask SALEEM | Studio scripts | SALEEM Fix | What it adds |
|---|---|---|---|---|---|---|---|---|---|
| **مجاني / Free** | individual | 0 | 0 | 1 | 5 | 20 | 3 | 3 | try Fix and Studio (3 each a month) |
| **صانع محتوى / Creator** | individual | **59** | 590 | 1 | 40 | 100 | 20 | 20 | 8 × the checks, full Fix and Studio allowances |
| **احترافي / Pro** | individual | **149** | 1,490 | 1 | 120 | 300 | 60 | 60 | 3 × Creator's allowances for freelancers and heavy publishers |
| **فريق / Team** | business | **799** | 7,990 | 5 | 300 | 500 | 100 | 100 | review and approval with roles, company policies (30 AI drafts, 100 tests a month), risk acceptance, audit-log export, 2 partner links |
| **أعمال / Business** | business | **2,490** | 24,900 | 20 | 1,000 | 1,500 | 300 | 300 | + unlimited partner links, API and webhooks, compliance analytics (100 policy drafts, 300 tests) |
| **مؤسسات / Enterprise** | business | by contract | by contract | by contract | by contract | by contract | by contract | by contract | + rule packs for your organisation and an SLA **as contract items** (no self-service checkout) |

Previous ladder (C4, 2026-11-29 morning): Creator 89, Pro 229, Team 1,190, Business 3,490 (60 / 200 / 300 / 1,500
checks).

**Rationale (proposed, not validated with customers):**

- **Two families, priced on different logic.** Individual plans are priced on monthly volume for one person; business
  plans are priced on the team (seats) plus the workflow (review, approval, company policies, partners, API).
- **Creator 59** is the entry point the owner set: low enough for a single creator who publishes sponsored posts every
  week (40 checks ≈ 10–20 ads with a fix-and-recheck each). Free → Creator is the biggest jump in value (8 × checks,
  full Fix and Studio) for the smallest price step.
- **Pro 149** = 2.5 × Creator's price for 3 × its allowances: the cost per check falls from ≈ 1.48 to ≈ 1.24 SAR, so a
  heavy publisher has a reason to move up. Pro adds volume only (there is no priority lane to sell, §3.1).
- **Team 799** for 5 seats ≈ **160 SAR per seat**, about one Pro subscription per member: a team pays roughly what its
  members would pay individually, and gets the workflow (roles, review, approval, company policies, risk acceptance,
  audit export, partner links). The previous ladder kept the same logic (Team ≈ 238/seat ≈ Pro 229); lowering Pro
  lowered Team with it.
- **Business 2,490** for 20 seats ≈ **125 SAR per seat** (≈ 22 % less per seat than Team), with 3.3 × Team's checks,
  unlimited partner links, API, webhooks and analytics: the plan for companies with several teams or agencies.
- **Enterprise** stays a contract: custom limits, rule packs for the organisation and an SLA are services, not
  self-service features. In this prototype there is no sales channel yet; the pricing page says so and offers the
  company demo or the Business plan.
- **Every price went down or stayed.** No existing (simulated) subscriber pays more at renewal; the renewal job charges
  the plan's current price. Existing simulated invoices are immutable and keep their historical amounts.
- Seats, features and the Free and Team allowances are unchanged, so no organisation crosses a seat or feature limit.

**Every plan includes:** text, image, video and PDF checks; the detailed report with regulatory references; full history
of ads and versions with version comparison; the printable compliance log (save as PDF). These are not plan
differentiators and are listed once on `/pricing` ("every plan includes").

**Price per seat (business):** Team ≈ 160 SAR/seat/month, Business ≈ 125 SAR/seat/month at full seats. With VAT:
Creator 67.85, Pro 171.35, Team 918.85, Business 2,863.50 SAR a month (yearly: 678.50, 1,713.50, 9,188.50,
28,635 SAR).

The catalogue lives in the database (`plans`, seeded by migration `20261129110000_v2_subscriptions`, features
corrected by `20261130110000_v2_seat_limits`, prices and allowances by `20261130150000_v2_price_ladder`). The public
pricing page, the in-app plan page and the server's limits all read it.

### 2.1 Pricing page and plan entry (owner redesign §7–§8)

| Plan button on `/pricing` | Signed out | Signed in |
|---|---|---|
| Free | `/login?demo=individual` (individual demo or sign-in) | `/dashboard` |
| Creator, Pro | `/signup?plan=<id>&interval=<month\|year>` → `/welcome?plan=` (personal space) → `/billing?plan=` order summary | `/billing?plan=<id>&interval=` order summary |
| Team, Business | `/signup?plan=<id>&interval=&intent=business` → `/welcome?plan=` (create the organisation) → `/billing?plan=` | `/billing?plan=<id>&interval=` |
| Enterprise | `/pricing?audience=business#enterprise` (contract path) | same |

`/login?plan=<id>&interval=` (the "have an account?" link of a paid entry) signs in and goes straight to the order
summary. On `/billing`, a plan of the other account type offers to switch to (or create) the matching workspace.
The routing rules are in `frontend/src/features/pricing/planModel.ts` (`planCta`) and tested in `planModel.test.ts`.

## 3. Entitlements and where they are enforced

### 3.1 Entitlement truth audit (2026-11-29, final polish)

Every feature that the catalogue, `/pricing` or `/billing` advertised, checked against the code. "Gated" means the
server refuses it when the plan lacks it.

| Feature (advertised on) | Real? | Gated by plan on the server? | Decision |
|---|---|---|---|
| Ad checks, Ask, Studio scripts, Fix corrections, policy drafts and tests (monthly allowances) | yes | **yes**: `ai_reserve` (atomic, charged once per job; `analyze`, `ask`, `studio`, `fix`, `internal-rules-draft`, rule tests in `analyze`) | kept |
| Voice allowance (`limits.voice`) | no server voice provider; voice-overs are recorded or generated in the browser (free, local) | nothing consumes it | **meter removed** from `/billing`; never on `/pricing` |
| Image / video generation (`limits.image/video` = 0) | no provider | 0 everywhere | not advertised |
| Clip length (90 s), batch size | yes | **yes**: `submissions_force_initial_state` trigger | not advertised (same on every plan) |
| Seats | yes | **yes, new**: triggers on `org_invites` / `org_members` (§3.2) | kept |
| Partner links (Team 2, Business unlimited) | yes | **yes**: `plan_feature('partner_links')` on create; **new**: trigger also on reactivation / extending an expired link, under a per-org lock | kept |
| API keys | yes (`api` function) | **yes**: `create_api_key` + `api_key_check` via `org_feature('api')` | kept (Business) |
| Webhooks | yes (`webhooks-deliver`) | **yes**: `save_webhook_endpoint`; deliveries are queued only while `org_feature('api')` holds | kept (Business) |
| Compliance analytics | yes | **yes**: `org_feature('analytics')` | kept (Business) |
| Review and approval workflow | yes | organisation feature (every business plan has it; a lapsed org keeps its workflow but drops to the free AI allowance) | kept, not a differentiator between business plans |
| Company policies | yes | **gated now**: `org_feature('internal_rules')` needs `company_rules` (Team+); AI drafting/testing also metered | kept |
| Risk acceptance | yes | **gated now**: `org_feature('risk_acceptance')` needs the plan; **moved to Team** (was Business-only on paper but never gated) | claim corrected |
| Audit-log export | yes (CSV of the audit log that owners/admins can read) | client-side export of readable rows; cannot be meaningfully gated | **moved to Team** (all business plans); claim corrected |
| Full history | yes for everyone (free included) | no | **removed as a plan differentiator** (listed under "every plan includes") |
| Version comparison and export | yes for everyone (compare tab, printable compliance log) | no | **removed as a differentiator** (Creator/Pro claimed it; Free has it too) |
| Priority processing (Pro, Business, Enterprise) | **no**: there is no queue or priority lane; every analysis starts at once | — | **claim removed** (`priority = false` everywhere) |
| Dedicated rule packs (Enterprise) | company policies exist; a dedicated pack is a services/contract item | contact sales only | **reworded** "rule packs for your organisation (by contract)" |
| SLA (Enterprise) | no SLA monitoring in the product | contact sales only | **reworded** "service level agreement (by contract)" |
| 14-day Team trial | yes (`organizations_start_trial`) | ends without a card → free allowance | kept |

### 3.2 Seats (enforced, migration `20261130110000_v2_seat_limits`)

- **What counts.** A seat is an **active internal member**: owner, admin, compliance lead, reviewer, legal, creator,
  viewer. External partners (`external_uploader`, `external_reviewer`) **never** take a seat; partner links have their
  own limit. An open invitation for an internal role (not accepted, revoked or expired) **reserves** a seat.
- **Limit.** `plans.seats` of the organisation's effective plan (Team 5, Business 20, Enterprise no plan cap). While
  a downgrade is scheduled, the **smaller** of the current and the scheduled plan applies to new seats, so the team
  cannot grow past the plan it is moving to.
- **Where.** `BEFORE` triggers on `org_invites` (insert) and `org_members` (insert, and updates that turn a row into a
  seat: external → internal role, pending → active). This covers `create_org_invite`, `accept_org_invite`,
  `set_org_member_role`, `decide_partner_access` and any future path. Internal → internal role changes never need a
  seat. Error: `code:seat_limit`, with `DETAIL` `{"used","reserved","limit"}`.
- **Concurrency.** Every check takes `pg_advisory_xact_lock(hashtext('org_seats'), hashtext(org))` before counting,
  in the same transaction as the write. Verified with two real sessions on the isolated stack: the second invitation
  for the last seat waited for the first to commit, then counted it (`reserved: 1`) and was refused.
- **Who is checked.** End-user requests (session role `authenticated`). The service role (demo seed, edge functions,
  maintenance) is trusted, like the enabled-roles check (D241).
- **Over the limit** (legacy data, a lapsed subscription): nobody is removed; the organisation simply cannot add
  seats. `/billing` says so.
- **Plan changes.** A downgrade (or a checkout from a lapsed / legacy state) onto a plan with **fewer seats than active
  members** is refused (`code:seats_over_limit`); `/billing` shows "too small for your team" and disables it. Decision:
  **block**, not warn — a warn-only rule would let a team buy Business, add 20 people and keep them on Team.
- **Demo.** The sandbox stays on Business (20 seats; 7 internal personas). Visitors' invitations in a sandbox do
  **not** reserve seats, so one visitor cannot exhaust invitations for the next (visitor rows are purged after
  24 h). A visitor cannot downgrade the sandbox to Team (7 > 5), and the daily reset restores Business anyway.

### 3.3 Other entitlement facts

| Entitlement | Enforced by |
|---|---|
| Monthly AI allowance | `ai_reserve` (server, atomic). Charged once per user-visible job; retries or fallbacks never charge twice. |
| Feature gates | `plan_feature()` / `org_feature()` in the RPCs (API keys, webhooks, analytics, partner links, risk acceptance, company policies) |
| Trial | new organisations start on Team, `trialing`, for 14 days |

**Demo:**

- The public sandbox organisation runs on **Business** and the individual demo on **Creator** (simulated; 40 checks a month since the 2026-11-29 ladder).
- The daily billing job resets them, so a visitor's simulated change never breaks the next demo.
- The shared demo daily AI cap (`DEMO_AI_DAILY_LIMIT`) still protects provider spend.

## 4. Estimated AI operating cost (assumptions)

**Prices used** (verified prices recorded in `backend/supabase/functions/_shared/pipeline/cost.ts`, checked
2026-11-29 against the Google AI Studio and OpenAI pricing pages, see `SALEEM_AI_ARCHITECTURE.md`):

- Gemini 3.6 / 3.8 Flash (primary): $0.75 per 1M input tokens, $3.75 per 1M output tokens (thinking included).
  **Google's announced price from 2027-01-01: $1.50 / $7.50 (double).**
- OpenAI `gpt-6.2-sol` (text/image fallback only; no audio or video input): $2.00 / $10.00.
- 1 USD = 3.75 SAR.

**Token assumptions** (not measured on production traffic):

| Job | Assumed input tokens | Assumed output + thinking tokens | Gemini Flash now | Gemini Flash from 2027 | OpenAI fallback |
|---|---|---|---|---|---|
| Text post check | ~6,000 | ~2,000 | $0.012 ≈ 0.045 SAR | ≈ 0.09 SAR | $0.032 ≈ 0.12 SAR |
| Image check | ~8,000 | ~2,500 | $0.015 ≈ 0.058 SAR | ≈ 0.115 SAR | — |
| 60–90 s video check (≈ 60 frames + audio + transcript) | ~40,000 | ~5,000 | $0.049 ≈ 0.183 SAR | ≈ 0.366 SAR | not sent to OpenAI |
| Fix / Studio script / Ask answer / policy draft or test | ~4,000 | ~1,500 | $0.0086 ≈ 0.032 SAR | ≈ 0.065 SAR | $0.023 ≈ 0.086 SAR |

**Worst case: a plan's full allowance used, every check a video** (excluding hosting, storage, VAT and support):

| Plan | Price excl. VAT (SAR) | Allowance used | Worst-case AI cost now (SAR) | Share now | Worst case from 2027 (SAR) | Share from 2027 |
|---|---|---|---|---|---|---|
| Free | 0 | 5 checks + 26 light jobs | ≈ 1.75 a user | — | ≈ 3.5 a user | — |
| Creator | 59 | 40 checks + 140 light jobs | ≈ 11.8 | ≈ 20 % | ≈ 23.7 | ≈ 40 % |
| Pro | 149 | 120 checks + 420 light jobs | ≈ 35.5 | ≈ 24 % | ≈ 71.0 | ≈ 48 % |
| Team | 799 | 300 checks + 830 light jobs | ≈ 81.7 | ≈ 10 % | ≈ 163 | ≈ 20 % |
| Business | 2,490 | 1,000 checks + 2,500 light jobs | ≈ 264 | ≈ 11 % | ≈ 527 | ≈ 21 % |

Previous ladder at today's prices: Creator ≈ 21 %, Pro ≈ 27 %, Team ≈ 7 %, Business ≈ 11 %. The new allowances keep
the worst case at or below the previous ratios at today's prices.

**Reading the table:**

- The worst case assumes every check is a long video and every allowance is used to the last unit; text and image
  checks cost a quarter to a third of a video check. Real usage is unknown until there is live traffic.
- The individual plans carry the highest ratio. If Google's 2027 price applies and heavy video use is common, Pro's
  worst case approaches half of its price: review Pro's price or allowances before 2027-01-01, or route part of the
  work to a cheaper model once its price is verified.
- Business plans stay around 10 % today (20 % from 2027) because a seat-based price grows faster than AI use.

**Caveats:**

- A fallback answer from OpenAI costs ≈ 2.5–3 × a Gemini text check; frequent failovers would raise the ratios.
- Unknown prices (e.g. the Gemini Flash-Lite fallback) are recorded as null, never 0.
- The real cost per analysis must be measured from `analysis_runs.cost_usd` and `ai_usage` once live traffic exists.

## 5. Revenue streams

1. Subscriptions (above): the core.
2. Overage or top-up packs of checks: not implemented. A natural next step, and `ai_reserve` already meters per
   capability.
3. Enterprise contracts: dedicated rule packs (for example a bank's internal advertising policy), SLA, onboarding.
4. Agency collaboration: agencies submit on behalf of brands through partner links (2 on Team, unlimited on Business). Partners do not take seats, which keeps the brand as the paying customer and the agency onboarding free (an assumption to test).
5. API usage (Business): integration into existing marketing tools.

## 6. Prototype payment simulation

**In the product** (`/billing`):

1. Pick a plan (monthly or yearly).
2. An order summary shows price, VAT 15% and total.
3. **Confirm (simulated payment).**
4. `simulate_checkout` writes a `billing_events` row with `status = 'simulated_paid'` and an invoice number
   `SLM-SIM-YYYY-NNNNNN`.
5. Upgrades apply at once; downgrades are scheduled for the period end.
6. Cancel and resume are available.
7. Billing history is shown to owners and admins.

**Lifecycle rules (checked 2026-11-29; `simulate_checkout` is the single source, the page mirrors it):**

| Action | Effect | Amount now |
|---|---|---|
| Subscribe (no live subscription, or during the trial) | applies now, new period | full price + 15 % VAT |
| Upgrade (higher monthly price, or monthly → yearly on the same plan) | applies now, new period, **no proration** in the prototype | full price + VAT |
| Downgrade (lower monthly price, yearly → monthly on the same plan, or a paid individual plan → Free) | scheduled for the period end; refused if the team has more members than the new plan's seats | 0 |
| Cancel | renewal stops at the period end | 0 |
| Resume / keep current plan | clears a scheduled cancellation or downgrade | 0 |
| Renewal (daily job) | new period at the (scheduled) plan's price | price + VAT |
| Trial end without a subscription | `expired` → free allowance; data stays readable | 0 |

VAT = `round(amount × 0.15, 2)`; total = amount + VAT (checked by a constraint). Invoices `SLM-SIM-YYYY-NNNNNN` are
written only for amounts above 0 and are immutable.

**Bugs fixed in the final polish:**

- the order summary decided "downgrade" with its own rule, so switching the **same plan** from yearly to monthly
  showed a full charge while the server scheduled a free downgrade; it now mirrors the server (`planChangeKind`);
- a monthly subscriber could not switch the same plan to yearly from `/billing` (the plan was marked current
  regardless of the interval);
- a scheduled downgrade showed the plan's id (`team`) instead of its name and could not be undone from the page
  (now "keep my current plan");
- server errors were all shown as a generic failure; each code now has its own message (seat numbers included);
- the voice meter showed an allowance that nothing consumes.

**What the simulation guarantees:**

- Every screen and every invoice says "simulated".
- **No card or payment field exists in the database, the API or the UI.**
- No payment provider is called, and nothing is charged.

## 7. Future billing integration

The data model is gateway-neutral:

- `subscriptions` has `simulated boolean`;
- `billing_events` has `status`, `invoice_no` and `meta jsonb`;
- the server alone changes plans (RPCs).

A real gateway (for example Moyasar, HyperPay or Tap in Saudi Arabia, or Stripe) would:

1. create a hosted checkout session instead of `simulate_checkout`;
2. confirm through a webhook that writes `billing_events` with `status 'paid'` and the gateway reference in `meta`;
3. add ZATCA-compliant e-invoicing (Saudi VAT e-invoice phase 2);
4. handle `past_due` with dunning.

This needs the owner's approval, merchant accounts and legal review. None of it is activated in the prototype.
