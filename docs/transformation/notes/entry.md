# ENTRY stream notes (owner redesign §5 billing, §6 login, §7 pricing, §8 CTA behaviour)

Status: implementation done; see "Tests" for what was run. Owner instruction: `OWNER_REDESIGN_OVERRIDE.md`.
Ownership: `POLISH_CONTRACTS.md` §9.

## 1. Price ladder (§7)

Migration `backend/supabase/migrations/20261130150000_v2_price_ladder.sql` (data only; rollback
`backend/supabase/rollbacks/20261130150000_v2_price_ladder.down.sql`; pgTAP `backend/supabase/tests/p25_price_ladder.test.sql`).
SAR excluding 15 % VAT; yearly = 10 × monthly everywhere. Proposed prices, not validated with customers.

| Plan | Monthly | Yearly | Seats | Checks | Fix | Studio | Ask | Was |
|---|---|---|---|---|---|---|---|---|
| Free | 0 | 0 | 1 | 5 | 3 | 3 | 20 | unchanged |
| Creator | **59** | 590 | 1 | 40 | 20 | 20 | 100 | 89 (60 checks) |
| Pro | **149** | 1,490 | 1 | 120 | 60 | 60 | 300 | 229 (200 checks) |
| Team | **799** | 7,990 | 5 | 300 | 100 | 100 | 500 | 1,190 (allowances unchanged) |
| Business | **2,490** | 24,900 | 20 | 1,000 | 300 | 300 | 1,500 | 3,490 (1,500 checks) |
| Enterprise | contract | contract | contract | contract | | | | unchanged |

Rationale and the AI-cost check (today's Gemini Flash prices and Google's announced 2027 doubling) are in
`SALEEM_BUSINESS_MODEL.md` §2 and §4. Every price went down or stayed; seats and features unchanged; billing_events
untouched (historical invoices keep their amounts; verified: 6 events, same total before/after on the isolated stack).

## 2. CTA routing (§8)

`frontend/src/features/pricing/planModel.ts` (`planCta`), tested in `planModel.test.ts`:

| Plan | Signed out | Signed in |
|---|---|---|
| Free | `/login?demo=individual` | `/dashboard` |
| Creator / Pro | `/signup?plan=&interval=` (plan entry) → `/welcome?plan=` → `/billing?plan=` order summary | `/billing?plan=&interval=` |
| Team / Business | `/signup?plan=&interval=&intent=business` → `/welcome?plan=` (inline organisation creation) → `/billing?plan=` | `/billing?plan=&interval=` |
| Enterprise | `/pricing?audience=business#enterprise` (contract panel) | same |

Also: `/login?plan=&interval=` signs in and goes to the order summary; signed-in visitors of `/login?plan=` or
`/signup?plan=` are redirected to `/billing?plan=`; `/billing?plan=` of the other account type shows a
"switch to / create the matching workspace" notice.

## 3. Pages

- `/pricing` (`features/pricing/PricingPage.tsx`): audience switch (individual vs business, with who-it-is-for),
  monthly / yearly toggle, cards with one primary action and a CTA note, price + VAT-inclusive + yearly saving,
  allowances as numbers, "everything in X, plus" (only enforced differentiators), concise comparison of real
  differences, Enterprise contract panel, every-plan-includes strip, FAQ, light honest notes.
- `/login` (`features/auth/AuthPages.tsx`, `DemoRolePicker.tsx` lazy): dark brand panel with the one-click demo
  (individual or company role), account column (sign in; create a personal or company account). Plan mode
  (`?plan=`): plan summary + steps instead of the demo. Kept: nine personas, `?demo=`, `?redirect=` check, password
  reset, all scripts' test ids.
- `/signup`: same frame; plan mode fixes the account type and keeps the plan; `/welcome` continues to the order
  summary (personal space or new organisation).
- `/billing`: plan hero card (status, renewal, included features, cancel/resume), usage, plan cards with change kind,
  order summary with VAT, history; workspace-mismatch notice.

## Files

`frontend/src/features/{auth,billing,pricing}/**`, `frontend/src/routes/_app/{login,signup,welcome}.tsx`,
`frontend/src/lib/api/billing.ts` (`usePlanCatalog(enabled)`), `frontend/src/i18n/modules/billing.{ar,en}.json`
(`billing.plans.*`, `billing.entry.*`, `billing.workspace.*`), migration + rollback + p25, `SALEEM_BUSINESS_MODEL.md`.
Touched outside the strict list (price mirrors the brief asked for): `backend/supabase/tests/p18_subscriptions.test.sql`
(new prices), `frontend/src/test/pricing.test.tsx` (new CTA routes; Link mock passes test ids).

## Tests

See the final report for the run results (filled in below).
