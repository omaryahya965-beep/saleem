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

Prices are in SAR, **excluding 15% VAT**. Yearly billing = 10 × the monthly price (two months free).

| Plan | Audience | Monthly | Yearly | Seats | Ad checks / month | Ask SALEEM | Studio scripts | SALEEM Fix | Main features |
|---|---|---|---|---|---|---|---|---|---|
| **مجاني / Free** | individual | 0 | 0 | 1 | 5 | 20 | 3 | 3 | text, image, video and PDF checks; reports; limited Fix and Studio |
| **صانع محتوى / Creator** | individual | 89 | 890 | 1 | 60 | 200 | 30 | 30 | + full Fix and Studio, full history, version comparison and export |
| **احترافي / Pro** | individual | 229 | 2,290 | 1 | 200 | 600 | 100 | 100 | + priority processing |
| **فريق / Team** | business | 1,190 | 11,900 | 5 | 300 | 500 | 100 | 100 | + review and approval workflow, company policies (30 drafts and 100 tests a month), 2 partner links |
| **أعمال / Business** | business | 3,490 | 34,900 | 20 | 1,500 | 2,000 | 400 | 400 | + unlimited partner links, API and webhooks, analytics, risk acceptance, audit export |
| **مؤسسات / Enterprise** | business | by agreement | by agreement | custom | custom | custom | custom | custom | + dedicated rule packs, SLA (contact; no self-service checkout) |

The catalogue lives in the database (`plans`, seeded by migration `20261129110000_v2_subscriptions`). The public
pricing page, the in-app plan page and the server's limits all read it.

## 3. Entitlements and where they are enforced

| Entitlement | Enforced by |
|---|---|
| Monthly AI allowance per capability (analysis, ask, script, correction, voice, rule drafting, rule testing) | `ai_reserve` (server, atomic). The allowance is charged once per user-visible job; provider retries or fallbacks never charge twice. |
| Seats | shown on `/billing` (members counted); enforcing seat limits on invite is **not** implemented yet |
| Feature gates: API keys, webhooks, analytics, partner-link count | `plan_allows()` in the respective RPCs |
| Review workflow, company policies | org feature flags plus the plan's feature set |
| Trial | new organisations start on Team, `trialing`, for 14 days |

**Demo:**

- The public sandbox organisation runs on **Business** and the individual demo on **Creator** (simulated).
- The daily billing job resets them, so a visitor's simulated change never breaks the next demo.
- The shared demo daily AI cap (`DEMO_AI_DAILY_LIMIT`) still protects provider spend.

## 4. Estimated AI operating cost (assumptions)

**Prices used.** Gemini 3.6/3.8 Flash at $0.75 per 1M input tokens and $3.75 per 1M output tokens (paid tier,
recorded in `pipeline/cost.ts` on 2026-11-19; a 2027 price change is also recorded there). 1 USD = 3.75 SAR.

**Token assumptions** (not measured on production traffic):

| Ad type | Assumed input tokens | Assumed output + thinking tokens | Est. cost / analysis |
|---|---|---|---|
| Text post | ~6,000 | ~2,000 | ≈ $0.012 (≈ 0.05 SAR) |
| Image | ~8,000 | ~2,500 | ≈ $0.015 (≈ 0.06 SAR) |
| 60–90 s video (≈ 60 frames + audio + transcript) | ~40,000 | ~5,000 | ≈ $0.05 (≈ 0.19 SAR) |
| Fix / Studio script / Ask answer | ~4,000 | ~1,500 | ≈ $0.009 (≈ 0.03 SAR) |

**Worst-case AI cost if a plan's full allowance is used, all as video** (excluding hosting, storage, VAT and support):

| Plan | Price excl. VAT (SAR) | Worst-case AI cost (SAR) | AI cost as share of price |
|---|---|---|---|
| Creator | 89 | ≈ 60 × 0.19 + 260 × 0.03 ≈ 19 | ≈ 21 % |
| Pro | 229 | ≈ 200 × 0.19 + 800 × 0.03 ≈ 62 | ≈ 27 % |
| Team | 1,190 | ≈ 300 × 0.19 + 830 × 0.03 ≈ 82 | ≈ 7 % |
| Business | 3,490 | ≈ 1,500 × 0.19 + 3,300 × 0.03 ≈ 384 | ≈ 11 % |

**Caveats:**

- An OpenAI fallback answer has a different price; GPT-class models may cost several times more per call.
- Unknown prices (e.g. the Gemini Flash-Lite fallback) are recorded as null, never 0.
- The real cost per analysis must be measured from `analysis_runs.cost_usd` and `ai_usage` once live traffic exists.

## 5. Revenue streams

1. Subscriptions (above): the core.
2. Overage or top-up packs of checks: not implemented. A natural next step, and `ai_reserve` already meters per
   capability.
3. Enterprise contracts: dedicated rule packs (for example a bank's internal advertising policy), SLA, onboarding.
4. Partner/agency seats: agencies submitting on behalf of brands through partner links.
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
