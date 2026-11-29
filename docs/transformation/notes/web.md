# WEB stream notes (public website, pricing, auth screens)

**Status: done** (2026-11-29). Started by the WEB agent, which got as far as `lib/api/billing.ts`; the coordinator
built the rest sequentially.

## Information architecture (D238)

**Header** (`features/public/PublicChrome.tsx`): الأفراد · الشركات · الأسعار · الأنظمة · تسجيل الدخول · **[جرّب العرض]**.

- "Try the demo" opens `/login?demo=open`. The demo picker is focused and scrolled into view: one click, no sign-up.
- The mobile drawer has the same entries. Signed-in visitors get "Dashboard" instead.

**Footer:**

| Group | Links |
|---|---|
| Product | individuals, business, pricing, sample report, regulations |
| Account | demo, sign in, sign up |
| Legal | as before |

**`/` (home), short:**

1. Hero: the primary action is the one-click demo; the sample report stays. A note says the demo needs no sign-up.
2. Facts strip.
3. **How it works**: 3 steps (`#how` kept).
4. Audiences: individuals vs companies, with demo deep links (`?demo=individual|organization`) and links to the
   audience pages.
5. **Live regulatory coverage** from `authority_coverage()` (anon): applied / advisory / not yet per authority. This
   is the engine's own C3 status, with the "not a regulator" notice.
6. **Pricing teaser**: the lowest paid price per audience from `plan_catalog()`. Hidden if the catalogue cannot be
   read; no hardcoded prices.
7. Trust.
8. Final CTA.

**Depth moved to `/individuals` and `/business`.** Each has a hero, four concrete questions or benefits, the existing
product sections (Journeys + BeforeAfter for individuals; Lifecycle + Capabilities + Collaboration for business),
that audience's plan grid, and the final CTA. Nothing was deleted from the product sections; they moved.

**`/pricing`:** individual/business tabs and a monthly/yearly toggle ("two months free").

- Cards show: price in SAR, seats, monthly allowances (checks, Fix, Studio, Ask), and feature lines derived from the
  plan's entitlements (`plans.features`).
- CTAs:

  | Plan | Destination |
  |---|---|
  | Free | `/signup?plan=free` |
  | Paid individual | `/signup?plan=<id>` |
  | Business | `/signup?plan=<id>&intent=business` (14-day trial) |
  | Enterprise | `/login?demo=organization` |
  | Any plan, signed in | `/billing?plan=…` (simulated checkout, workspace wave) |

- Notes: prices exclude 15% VAT; Enterprise pricing is by agreement; **payments are simulated, no real charge, no card
  data**.
- If the catalogue cannot be read, an honest error with retry is shown.

**Auth screens:** `/login`, `/signup`, `/forgot-password` and `/reset-password` now render in the public chrome
(SiteShell) for signed-out visitors, so visitors never see two different looks. Every demo `data-testid` is
unchanged.

- `?demo=` selects the audience.
- `?plan=` and `?intent=business` are kept in the sign-up metadata (`requested_plan`, `account_intent`).

## Copy and claims

- The privacy policy now names the processors: Supabase, Vercel, Google Gemini (primary AI) and OpenAI (fallback AI).
  It states what is sent and that the document is a prototype draft. The `[List of processors…]` placeholder is gone.
- The "we don't use your content to train models" claim is replaced by an honest free-tier caveat and a "do not
  upload confidential data" warning.
- The dead `landing.trustPrivacyBody` ("we never send your content to anyone") is corrected.
- No customers, logos, testimonials, statistics, regulator approval or accuracy claims appear anywhere.

## Security fix

The login `redirect` search parameter now also rejects `//host` (audit L15, open redirect).

## Files

**New:**

| File | Contents |
|---|---|
| `features/landing/HowItWorks.tsx` | three-step section |
| `features/landing/CoverageSnapshot.tsx` | live coverage |
| `features/landing/PricingTeaser.tsx` | pricing teaser |
| `features/landing/AudiencePages.tsx` | individuals / business pages |
| `features/pricing/PricingPage.tsx` | `PlanCard`, `PlanGrid`, `planFeatureLines` |
| `routes/_app/{pricing,individuals,business}.tsx` | new routes |
| `i18n/modules/web.{ar,en}.json` | strings |
| `test/pricing.test.tsx` | pricing tests |

**Changed:** `PublicChrome.tsx`, `LandingPage.tsx`, `Audiences.tsx`, `AuthPages.tsx`, `DemoRolePicker.tsx`
(`initial` prop), `lib/api/auth.tsx` (`requestedPlan`), `lib/api/billing.ts` (typed `plan_catalog` call; an unbound
`rpc` reference made every catalogue read fail), `routes/_app/{login,signup}.tsx` (search params), `SiteShell.tsx`
(public paths), `scripts/prerender.mjs` (new routes), `ar.json` / `en.json` (privacy copy).

## Browser review (isolated stack, Vite :3200)

Pages captured: `/`, `/individuals`, `/business`, `/pricing`, `/login?demo=open`, `/signup?plan=creator` and
`/rules`, in ar and en at 1440×900 and 390×844 (28 screenshots). The check found **no console errors and no
horizontal overflow**.

One fix came from viewing: the pricing cards stayed on their skeletons. The cause was the unbound
`supabase.rpc` reference in `billing.ts`; after the fix the plans render from the catalogue.

## Tests

| Check | Result |
|---|---|
| `test/pricing.test.tsx` | catalogue rendering, yearly toggle, VAT and simulated-payment notices, CTA destinations per plan, honest error state |
| Frontend suite | 37 files, 186 tests pass |
| lint | 0 errors |
| tsc | clean |
| Production build | ran out of memory on this machine once (rolldown allocation failure). The type-check and the dev server are fine; the full build is re-run in the QA wave. |

## For the workspace wave

- `/billing` (account plan page with the simulated checkout) is the target of the signed-in pricing CTAs and must
  read `?plan=&interval=`.
- Onboarding can read `user_metadata.requested_plan` to suggest the chosen plan.
