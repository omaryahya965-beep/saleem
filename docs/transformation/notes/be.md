# BE stream notes (final polish: backend, database, subscriptions)

Status: **done** (2026-11-29), pending only the coordinator-owned changes listed at the end.

## Done

1. **Seat limits enforced on the server** (migration `20261130110000_v2_seat_limits`).
   - Seat = active internal member (owner, admin, compliance_lead, reviewer, legal, creator, viewer). External
     partners never take a seat. Open internal invitations reserve a seat (not in demo sandboxes).
   - Limit = effective plan's `seats` (Team 5, Business 20, Enterprise none); while a downgrade is scheduled, the
     smaller of current and scheduled.
   - Enforced by `BEFORE` triggers on `org_invites` (insert) and `org_members` (insert; update of role/access_status
     that turns a row into a seat). Covers create/accept invitation, role change external → internal, partner
     approval, future paths. Internal → internal role changes never need a seat.
   - Concurrency: `pg_advisory_xact_lock(hashtext('org_seats'), hashtext(org))` before counting, same transaction.
     Verified with two real psql sessions on the isolated stack (A invites the last seat and sleeps 3 s; B started
     1 s later, waited, counted A's committed invitation (`reserved: 1`) and got `code:seat_limit`). Test rows removed.
   - Only end-user writes (session role `authenticated`) are checked; the service role (seed, edge functions) is
     trusted. Verified that `current_setting('role')` keeps the caller's role inside SECURITY DEFINER functions.
   - Over-limit organisations keep everyone, cannot add seats.
   - Plan changes onto a plan with fewer seats than active members: `code:seats_over_limit` (block, not warn).
   - Error `code:seat_limit` (P0001), DETAIL `{"used","reserved","limit"}`.
   - `my_subscription` gains `entitlements.seats_reserved` and `entitlements.seat_limit` (additive).
2. **Entitlement truth audit** → table in `SALEEM_BUSINESS_MODEL.md` §3.1.
   - Gated now: risk acceptance (`org_feature('risk_acceptance')` needs the plan; moved to Team), company policies
     (`org_feature('internal_rules')` needs `company_rules`), partner-link limit also on reactivation / extending an
     expired link (trigger, per-org lock).
   - Claims removed/reworded: priority processing (does not exist → `false` everywhere, never listed); full history
     and version comparison/export (available on every plan → "every plan includes", not a differentiator); audit
     export moved to Team (client-side CSV, cannot be gated); SLA and dedicated rule packs marked "by contract"; voice
     meter removed from `/billing` (nothing consumes it).
3. **Lifecycle check.** VAT, invoices, upgrade/downgrade/cancel/resume/renewal/trial end verified (pgTAP p18 + p23).
   Bugs fixed (frontend mirror of `simulate_checkout`): yearly → monthly on the same plan showed a full charge; monthly
   subscribers could not switch the same plan to yearly; scheduled plan shown as an id and not undoable; all server
   errors shown as generic. No server lifecycle bug found besides the missing seat check.
4. **`/pricing` and `/billing`.** Monthly equivalent of yearly prices and VAT-inclusive price on every paid card;
   "every plan includes" block; seat definition under business plans; FAQ (what counts, limit behaviour, seats,
   trial, change/cancel, "proposed prices, not tested with customers, payment simulated"). `/billing`: seats with
   reserved invitations and full/over warnings, plan change kind per plan, "too small for your team" (disabled),
   order summary "due now" + renewal price + no-proration note + seat block, "keep my current plan".
5. `SALEEM_BUSINESS_MODEL.md` updated (§2 plans, per-seat prices, §3 audit + seats, §5, §6 lifecycle + bugs).

## Files

- `backend/supabase/migrations/20261130110000_v2_seat_limits.sql`
- `backend/supabase/rollbacks/20261130110000_v2_seat_limits.down.sql`
- `backend/supabase/tests/p23_seat_limits.test.sql`, `backend/supabase/tests/p24_entitlements.test.sql`
- `frontend/src/lib/api/billing.ts` (`BillingError`, `planChangeKind`, `amountDueNow`, `seatsOver`,
  `monthlyEquivalent`, `billingErrorCode`, `seatDetail`; entitlements type)
- `frontend/src/features/billing/BillingPage.tsx` (error messages via `billingErrorMessage(e, t)` in `lib/api/billing.ts`),
  `frontend/src/features/billing/billing.test.ts`
- `frontend/src/features/pricing/PricingPage.tsx`
- `frontend/src/i18n/modules/billing.{ar,en}.json`
- `SALEEM_BUSINESS_MODEL.md`

## Tests (real results)

| Run | Result |
|---|---|
| Migration dry run (transaction, rolled back) then applied on the isolated stack | OK |
| Rollback dry run (transaction, rolled back) on the isolated stack | OK (functions dropped, catalogue restored) |
| `p23_seat_limits` alone | ok 1 |
| `p24_entitlements` alone | ok 1 |
| Full pgTAP `node scripts/isolated-stack.mjs test` (with p23 and p24) | **34 files, 286 tests, PASS** |
| Frontend `tsc --noEmit` (whole frontend) | clean |
| `eslint` on billing, pricing, `lib/api/billing.ts` | 0 errors (1 pre-existing fast-refresh warning in PricingPage) |
| Two-session concurrency test (isolated stack) | second invite waited and was refused |
| `vitest src/features/billing/billing.test.ts` | 11 passed (+ error-message cases) |
| `vitest src/test/pricing.test.tsx src/test/i18n-parity.test.ts` | 5 passed |

The migration was applied to the isolated stack with psql (not recorded in `supabase_migrations.schema_migrations`);
the next coordinator reset applies it normally.

## Coordinator-owned changes needed

1. **`backend/tests/rbac.test.ts`** (integration): org A gets 9 internal members through invitations on a fresh
   organisation (Team trial, 5 seats) → the 6th invitation now fails with `code:seat_limit`. Fix: right after
   `create_organization` for orgA, `await u.owner.c.rpc("simulate_checkout", { _plan: "business", _interval: "month", _org: orgA })`.
2. **Invite / role-change error messages** (`frontend/src/lib/api/features.ts` `errorCode` known list +
   `quota.*` in `ar.json`/`en.json`): add `seat_limit` and `seats_over_limit`. Suggested text = `billing.errors.seat_limit`
   / `billing.errors.seats_over_limit` (already in the billing module), or call
   `billingErrorMessage(e, t)` from `@/lib/api/billing` in `OrgPages.tsx` (FE) for the seat numbers.
3. **Regenerated DB types** (`node scripts/gen-db-types.mjs`): new RPCs `org_seat_limit(_org)` and
   `seat_check_applies()` are granted to `authenticated`; `my_subscription` is jsonb (no type change).
4. FE (optional): the members page could show "x of y seats" from `my_subscription(org).entitlements` and disable
   the invite button when full; the org settings page could hide risk-acceptance / company-policy toggles when
   `plan_allows(org, 'risk_acceptance' | 'company_rules')` is false (lapsed organisations).
5. `docs/DECISIONS.md`: record "seats = active internal members; invitations reserve; partners free; downgrade below
   the team size is blocked; priority claim removed; risk acceptance + audit export from Team".
