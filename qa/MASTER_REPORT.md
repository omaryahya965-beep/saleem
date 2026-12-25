# Master report

> Rounds 1 and 2, released on 24 December 2026 as `91d3607`. The next release is described in
> [ROUND_3_REPORT](ROUND_3_REPORT.md).

SALEEM quality and performance work, two rounds, 2026-12-24, on top of commit `9a128d4`.

**Verdict: READY TO PUSH.** The documented limitations below do not block it.

All checks pass, sign-in is under 1.5 s, and the regressions of the first round are gone. Two targets are met only
partly ([PERFORMANCE_AFTER](PERFORMANCE_AFTER.md)). Nothing
was committed, pushed or deployed, and production was only read.

## Most noticeable results

Local production builds with a simulated distance to the database ([method and all figures](PERFORMANCE_COMPARISON.md)).

| Metric | Original | Round 1 | Round 2 | Against original |
|---|---:|---:|---:|---:|
| Demo sign-in to dashboard (owner) ¹ | 1643 ms | 1673 ms | **1350 ms** | −18% |
| Demo sign-in to dashboard (individual) | 2087 ms | 1732 ms | **1403 ms** | −33% |
| Open an advertisement (owner) | 1959 ms | 583 ms | **594 ms** | −70% |
| Refresh the dashboard (owner) | 827 ms | 110 ms | **114 ms** | −86% |
| Review queue, first visit | 1162 ms | 35 ms | **38 ms** | −97% |
| Home page on a slow phone, LCP | 3640 ms | 2044 ms | **1408 ms** | −61% |
| Pricing on a slow phone, LCP | 3092 ms | 3540 ms | **1272 ms** | −59% |
| Pricing on a slow phone, reacts to taps | 2792 ms | 3500 ms | **2341 ms** | −16% |
| Information tab, blocked on a very slow device | 584 ms | 584 ms | **184 ms** | −68% |
| Dashboard query at 5,000 advertisements ² | 311 ms | 4 ms | **4 ms** | −99% |

¹ Needs `demo-login` to be redeployed; otherwise about 1700 ms. ² Needs the migration.

One small regression remains: opening the advertisement list blocks the page 16 ms longer on a slow phone, because the
rows are now there at once.

## Correction

The first report said that the delay was measured from Saudi Arabia. It was measured from the development computer,
which is outside Saudi Arabia. The simulated 330 ms is a plausible value for Saudi users (200–350 ms), not a measured
one. The comparison between the builds is not affected.

## Numbers

| | |
|---|---|
| Automated tests | 1,118 passed, 0 failed, 0 skipped (304 frontend, 435 backend, 301 database, 66 end-to-end, 12 browser behaviour) |
| Bugs | 25 found, 25 fixed |
| Issues left by round 1 | 11: 6 fixed, 1 reduced, 2 for you to decide, 2 left with the reason |
| New dependencies | none |
| Migrations | 1, with rollback, optional |
| Edge Functions to redeploy | 1 (`demo-login`), optional |

## Independent review

Three reviewers looked at correctness, speed, and server and deployment, without seeing each other's work. They found
no blocker. Every confirmed finding was fixed, among them two mistakes of this round that could have replaced the whole
page after a failed download. The fixes were tested, but not reviewed a second time.

## Limitations

1. **Prerendering is proven in Vercel's documented build image, not on Vercel.** A failure is now visible in the build
   log, on the site and in the smoke suite.
2. **No measurement from Saudi Arabia.** Do it after the deployment.
3. **Distance remains.** Each request not loaded ahead costs one round trip to Sydney. Moving is your decision:
   [REGION_STRATEGY](REGION_STRATEGY.md).
4. **Not exercised:** real AI, email, outside webhooks, physical iPhones, many simultaneous users.

More in [REMAINING_ISSUES](REMAINING_ISSUES.md).

## What to do

Follow [DEPLOYMENT_CHECKLIST](DEPLOYMENT_CHECKLIST.md): push, look for `PRERENDER COMPLETE`, run the smoke suite; then
the migration and `demo-login`, both optional.

## Reports

- System: [PROJECT_ARCHITECTURE](PROJECT_ARCHITECTURE.md), [FEATURE_INVENTORY](FEATURE_INVENTORY.md),
  [CACHE_STRATEGY](CACHE_STRATEGY.md)
- Quality: [QA_COVERAGE_MATRIX](QA_COVERAGE_MATRIX.md), [BUG_REPORT](BUG_REPORT.md),
  [FIXES_IMPLEMENTED](FIXES_IMPLEMENTED.md), [REGRESSION_RESULTS](REGRESSION_RESULTS.md),
  [REMAINING_ISSUES](REMAINING_ISSUES.md)
- Speed: [PERFORMANCE_BEFORE](PERFORMANCE_BEFORE.md), [PERFORMANCE_AFTER](PERFORMANCE_AFTER.md),
  [PERFORMANCE_COMPARISON](PERFORMANCE_COMPARISON.md), [FRONTEND](FRONTEND_OPTIMIZATIONS.md),
  [BACKEND](BACKEND_OPTIMIZATIONS.md), [DATABASE](DATABASE_OPTIMIZATIONS.md), [VERCEL](VERCEL_OPTIMIZATIONS.md)
- Release: [MIGRATION_GUIDE](MIGRATION_GUIDE.md), [DEPLOYMENT_CHECKLIST](DEPLOYMENT_CHECKLIST.md),
  [POST_DEPLOYMENT_TESTS](POST_DEPLOYMENT_TESTS.md)
- Decisions for you: [REGION_STRATEGY](REGION_STRATEGY.md), [DEMO_EVENT_READINESS](DEMO_EVENT_READINESS.md)
- [PROGRESS](PROGRESS.md)

## Changed files

Deleted (unused): `frontend/src/components/feedback/RoutePending.tsx`

New (besides `qa/` and the font files in `frontend/src/fonts/`):

- `backend/supabase/migrations/20261224100000_perf_promotions_read_policy.sql`
- `backend/supabase/rollbacks/20261224100000_perf_promotions_read_policy.down.sql`
- `backend/supabase/tests/p27_promotions_read_policy.test.sql`
- `frontend/src/components/layout/AppFrame.tsx`
- `frontend/src/components/layout/MobileActionBar.tsx`
- `frontend/src/components/layout/NavProgress.tsx`
- `frontend/src/components/layout/siteFrame.ts`
- `frontend/src/components/layout/usePreloadSections.ts`
- `frontend/src/components/ui/Toaster.tsx`
- `frontend/src/features/libraries/workspace.ts`
- `frontend/src/lib/api/allRows.ts`
- `frontend/src/lib/api/orgSettings.ts`
- `frontend/src/lib/api/warm.ts`
- `frontend/src/lib/api/workState.ts`
- `frontend/src/lib/api/workload.ts`
- `frontend/src/lib/cachePersist.ts`
- `frontend/src/lib/firstPaint.ts`
- `frontend/src/lib/offlineChunks.ts`
- `frontend/src/lib/warmRoute.ts`
- `frontend/src/test/demo-login-retry.test.ts`
- `frontend/src/test/offline-chunks.test.ts`
- `frontend/src/test/qa-perf-cache.test.ts`
- `frontend/src/test/qa-report-media.test.tsx`
- `frontend/src/test/qa-round2.test.tsx`
- `scripts/perf-interactions.mjs`
- `scripts/perf-journeys.mjs`
- `scripts/perf-latency-proxy.mjs`
- `scripts/perf-vitals.mjs`
- `scripts/qa-functional.mjs`
- `scripts/qa-responsive.mjs`
- `scripts/smoke-production.mjs`
- `scripts/subset-fonts.mjs`

Modified:

- `backend/supabase/config.toml`
- `backend/supabase/functions/demo-login/index.ts`
- `backend/tests/demo-login.test.ts`
- `backend/tests/isolation.test.ts`
- `docs/DECISIONS.md`
- `docs/saleem-v2/PROGRESS.md`
- `frontend/src/components/layout/Notifications.tsx`
- `frontend/src/components/layout/SiteShell.tsx`
- `frontend/src/components/layout/WorkspaceSwitcher.tsx`
- `frontend/src/components/layout/useQueueBadge.ts`
- `frontend/src/components/ui/Controls.tsx`
- `frontend/src/components/ui/Overlays.tsx`
- `frontend/src/components/ui/index.ts`
- `frontend/src/features/auth/AuthPages.tsx`
- `frontend/src/features/auth/DemoRolePicker.tsx`
- `frontend/src/features/enterprise/AnalyticsPage.tsx`
- `frontend/src/features/enterprise/AskPage.tsx`
- `frontend/src/features/enterprise/FeaturesPage.tsx`
- `frontend/src/features/fix/FixPage.tsx`
- `frontend/src/features/landing/AudiencePages.tsx`
- `frontend/src/features/landing/CoverageSnapshot.tsx`
- `frontend/src/features/landing/HowItWorks.tsx`
- `frontend/src/features/landing/PricingTeaser.tsx`
- `frontend/src/features/landing/sections.tsx`
- `frontend/src/features/libraries/WorkSummary.tsx`
- `frontend/src/features/libraries/orgPicker.ts`
- `frontend/src/features/org/OrgHome.tsx`
- `frontend/src/features/org/WorkspaceOverview.tsx`
- `frontend/src/features/personal/PersonalAdPanel.tsx`
- `frontend/src/features/personal/PersonalDashboard.tsx`
- `frontend/src/features/personal/PersonalLibrary.tsx`
- `frontend/src/features/personal/creator.tsx`
- `frontend/src/features/pricing/PricingPage.tsx`
- `frontend/src/features/promotions/PromotionPage.tsx`
- `frontend/src/features/promotions/PromotionsListPage.tsx`
- `frontend/src/features/reports/IssueList.tsx`
- `frontend/src/features/reports/MediaPanel.tsx`
- `frontend/src/features/reports/ReportView.tsx`
- `frontend/src/features/reports/RuleOutcomes.tsx`
- `frontend/src/features/review/AuditPage.tsx`
- `frontend/src/features/review/QueuePage.tsx`
- `frontend/src/features/review/ReviewActions.tsx`
- `frontend/src/features/rulebook/OrgRulebook.tsx`
- `frontend/src/features/rulebook/categories.ts`
- `frontend/src/features/rulebook/explorer.tsx`
- `frontend/src/features/studio/StudioPage.tsx`
- `frontend/src/features/submissions/NewCheckPage.tsx`
- `frontend/src/i18n/ar.json`
- `frontend/src/i18n/en.json`
- `frontend/src/i18n/index.tsx`
- `frontend/src/lib/api/auth.tsx`
- `frontend/src/lib/api/billing.ts`
- `frontend/src/lib/api/data.ts`
- `frontend/src/lib/api/flows.ts`
- `frontend/src/lib/api/hooks.ts`
- `frontend/src/lib/api/personal.ts`
- `frontend/src/lib/api/promotions.ts`
- `frontend/src/lib/api/review.ts`
- `frontend/src/lib/api/roles.ts`
- `frontend/src/lib/prerender.ts`
- `frontend/src/lib/supabase.ts`
- `frontend/src/main.tsx`
- `frontend/src/router.tsx`
- `frontend/src/routes/__root.tsx`
- `frontend/src/routes/_app.tsx`
- `frontend/src/routes/_app/analytics.tsx`
- `frontend/src/routes/_app/audit.tsx`
- `frontend/src/routes/_app/billing.tsx`
- `frontend/src/routes/_app/checks.$id.tsx`
- `frontend/src/routes/_app/claims.tsx`
- `frontend/src/routes/_app/dashboard.tsx`
- `frontend/src/routes/_app/disclaimers.tsx`
- `frontend/src/routes/_app/new.tsx`
- `frontend/src/routes/_app/org/$id.index.tsx`
- `frontend/src/routes/_app/products.tsx`
- `frontend/src/routes/_app/promotions/$id.tsx`
- `frontend/src/routes/_app/promotions/$id_.fix.tsx`
- `frontend/src/routes/_app/promotions/index.tsx`
- `frontend/src/routes/_app/queue.tsx`
- `frontend/src/routes/_app/rules.tsx`
- `frontend/src/routes/_app/settings.tsx`
- `frontend/src/routes/_app/studio.tsx`
- `frontend/src/styles.css`
- `frontend/src/test/rulebook-version.test.ts`
- `frontend/vercel.json`
- `frontend/vite.config.ts`
- `package-lock.json`
- `scripts/mock-auth.mjs`
- `scripts/personal-walkthrough.mjs`
- `scripts/prerender.mjs`
- `scripts/qa-walk.mjs`
- `scripts/studio-walkthrough.mjs`
