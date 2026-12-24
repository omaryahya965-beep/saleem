# Round 3: fixes, full coverage, performance

25 December 2026. Compared with the live release `91d3607`. Nothing was committed, pushed, deployed or changed in
production when this was written.

**Verdict: ready for one release commit, with one small database migration.**

## The nine approved problems

| # | Problem | Cause | Fix |
|---|---|---|---|
| 1 | Demo samples became "check failed" after 10–15 minutes | A job that fails stuck checks did not tell "stuck" from "never started" | The job skips checks nobody started. Really stuck ones still fail, with their reason |
| 2 | Queue and dashboard disagreed about overdue | Two different rules | One rule everywhere: deadline passed, or waiting longer than the organisation's review period |
| 3 | `/sample` downloaded 2.8 MB before play | The browser fetched the whole video for its length | Downloaded only when played; jumping from the transcript still works |
| 4 | Unchecked ads said "being checked now" | The screens read "queued" as "running" | "Not checked yet" on the ad, in the lists, the archive and the campaign pages |
| 5 | One visitor's sign-out ended other visitors' sessions | Sign-out was global, and all visitors of a role share one account | Demo accounts sign out on this device only. Real accounts are unchanged |
| 6 | Same data requested twice on two pages | Two parts asked separately | One request |
| 7 | Error when notifications could not be marked as read | The failure was not handled | They stay unread and are marked next time |
| 8 | Sign-in choice overlapped at 320 px (the overlap you saw) | Icon and text side by side | Stacked on very narrow phones |
| 9 | Pages without a main heading | Notices used a second-level heading | Exactly one on each of the 25 pages and notices checked |

**Evidence.** Problem 5 was reproduced first with separate browsers: after A left, B's requests were refused (403, 401) and
B's session could not be renewed. The same script passes for all 10 demo roles on the new version. `scripts/qa-round3.mjs`
runs seven checks for the others: the live release fails six, the new version passes all seven. Samples stay
"not checked" after 15, 30 and 60 minutes with the real job run each time.

## Found while completing the tests, and fixed

| Severity | Problem |
|---|---|
| High | A report could not be shared: every check opens inside its advertisement, where the menu was hidden |
| High | "Check again" on a finished personal ad announced a check that never ran. It now says that the saved result stands |
| Medium | Several notifications said only "new notification" or showed raw text such as `{step}` |
| Medium | A new rulebook draft could stay invisible on the administration page |
| Medium | Analytics and calibration left out today's data between midnight and 03:00 in Riyadh |
| Low | The plan's counter was one check behind until a reload; no message when a share link could not be revoked; the company rules page offered DOCX, which it refuses; one grammar mistake |

An independent reviewer read the changes three times. It found, among others, that fix 1 would have kept files of
never-started checks beyond the promised 24 hours, and that a real "check again" would have repeated paid AI runs for an
unchanged ad. Both were corrected before this report.

## Tests

| Test | Result |
|---|---|
| Frontend / backend unit tests | 332 / 435 passed |
| Database tests, after rebuilding from all migrations | 39 files, 316 passed |
| End-to-end suite | 66 of 66 |
| Individual journeys / company journeys | 23 of 23 / 23 of 23 ¹ |
| Demo independence, all 10 demo roles | passed |
| Functional / rule links / round 3 checks | 12 of 12 / 14 of 14 / 7 of 7 |
| Screen sizes, 3 browser engines | 1,404 checks, 0 problems ² |
| Production build | 16 of 16 pages prerendered |
| Code checks, types, server functions, evaluation set | passed, 0 errors |
| Migration: forward, back, forward | identical functions afterwards |

¹ One company journey first failed because the test expected an old label. It was corrected and that journey repeated alone.
² Chromium was repeated on the final build; Firefox and Safari's engine ran on the build before the last text changes.

The AI in all of these is a stand-in. **No real AI answer, email or outside webhook was tested.** Details:
[QA_COVERAGE_MATRIX](QA_COVERAGE_MATRIX.md).

## Performance

Both versions on the same computer, one after the other, with 380 ms simulated per request to the database. Median.

| | Live release | New version | |
|---|---:|---:|---|
| Demo sign-in, company owner | 1,853 ms | **1,471 ms** | −21% |
| Demo sign-in, individual | 1,925 ms | **1,526 ms** | −21%, just above the 1.5 s target |
| Rulebook, first visit ³ | 504 ms | **72 ms** | −86% |
| Data before playing on `/sample` | 2.8 MB | **0** | |
| Open an ad, reload, return to a page | 63–595 ms | 60–583 ms | unchanged |
| Public pages on a slow phone, largest paint | 1.1–3.2 s | 1.1–3.2 s | unchanged, `/sample` too |

³ After two seconds on the home page. Whoever opens it at once still waits about 530 ms.

**Slow first sign-in after a quiet period.** Measured on the live site with harmless requests: after ten quiet minutes the
sign-in service took 1.2–1.3 s instead of 0.37 s, three times out of three; the `demo-login` function took 1.3 s twice and
0.6 s once. The database interface changed less (0.6 s). So both services wake up, and code cannot remove it. No artificial traffic was added.

**What is left** is distance: three requests that each need the answer before. See the region section.

## Backups

There is **no backup of the live data today**. A free daily, encrypted copy of the database plus a weekly copy of the
files is prepared in [ops/backup](../ops/backup), and **not active**. Rehearsed with invented data: database wiped and
restored in 9 seconds, 72 tables and 8 scheduled jobs identical; three deleted files noticed and put back.
Recommendation: switch it on now, and add Supabase Pro when the first customers pay. Steps:
[BACKUP_STRATEGY](BACKUP_STRATEGY.md).

## Region

Do not move with this release. If measurements from real Saudi home and mobile connections confirm today's figures
(Sydney 204 ms, Frankfurt 82 ms, Zurich 75 ms, from Saudi data centres), move the database to Europe as a separate, rehearsed
project. See [REGION_STRATEGY](REGION_STRATEGY.md).

## Still open

**Decided by the owner on 25 December 2026**

1. Repeated paid checks and the review period of resubmitted ads: planned, not part of this release
   ([FUTURE_IMPROVEMENTS](FUTURE_IMPROVEMENTS.md)).
2. The database stays in Sydney until there are real measurements from Saudi homes and phones.
3. Partner sign-in asks for a 6-digit code, but the standard email contains only a link. The page now mentions both; the
   live email template is to be checked.
4. An automatic daily backup is wanted. Its destination is approved separately before anything is copied.

**Missing in the interface, not built**

- A self-approval rule cannot be changed or removed after saving.
- A disclaimer cannot be archived.
- Legal does not see the escalation question on the ad's first tab; it is in the history.

**Harmless:** four refused background requests right after an account is deleted. The user sees nothing.

## Releasing it

Edge Functions: **none to deploy**. Settings and secrets: none. Steps and way back: [DEPLOYMENT_CHECKLIST](DEPLOYMENT_CHECKLIST.md).
Samples that already show "failed" on the live site stay so; they disappear with their demo sessions.

## Files

`git status` lists everything; all of it belongs to this one release.

| Area | Files |
|---|---|
| Database | migration `20261225100000_never_started_and_overdue.sql`, its rollback, test `p28` |
| Frontend, new | `lib/overdue.ts`, `features/reports/useNeverStarted.ts`, 6 test files |
| Frontend, changed | `components/feedback/ApiErrorState.tsx`, `components/layout/AppFrame.tsx`, `components/layout/Notifications.tsx`, `components/layout/usePreloadSections.ts`, `components/ui/Surfaces.tsx`, `features/admin/EvalPage.tsx`, `features/admin/MetricsPage.tsx`, `features/admin/RulebookAdminPage.tsx`, `features/archive/ArchivePages.tsx`, `features/auth/DemoRolePicker.tsx`, `features/compliance-log/LogPage.tsx`, `features/enterprise/CalibrationPage.tsx`, `features/enterprise/PartnerPage.tsx`, `features/libraries/ClaimsPage.tsx`, `features/libraries/WorkSummary.tsx`, `features/org/OrgHome.tsx`, `features/org/OrgPages.tsx`, `features/org/roleAgenda.ts`, `features/personal/PersonalAdPanel.tsx`, `features/personal/PersonalDashboard.tsx`, `features/personal/creator.tsx`, `features/products/ProductsPage.tsx`, `features/promotions/InfoSections.tsx`, `features/promotions/PromotionPage.tsx`, `features/promotions/PromotionsListPage.tsx`, `features/promotions/model.ts`, `features/reports/CheckPage.tsx`, `features/reports/ProcessingView.tsx`, `features/reports/ReportView.tsx`, `features/reports/model.ts`, `features/review/AuditPage.tsx`, `features/review/QueuePage.tsx`, `features/rulebook/orgContext.ts`, `features/sample/stages.tsx`, `features/share/SharePages.tsx`, `features/submissions/DashboardPage.tsx`, `features/verify/VerifyPage.tsx`, `lib/api/auth.tsx`, `lib/api/data.ts`, `lib/api/features.ts`, `lib/api/flows.ts`, `lib/api/hooks.ts`, `lib/api/promotions.ts`, `lib/api/review.ts`, `lib/api/rules.ts`, `lib/api/warm.ts`, `routes/__root.tsx` |
| Texts and types | `i18n/{ar,en}.json`, `i18n/modules/{me,flow}.{ar,en}.json`, `types/supabase.ts` |
| Changed tests | `creator-model.test.ts`, `demo-login-retry.test.ts`, `promotions.test.ts`, `qa-round2.test.tsx`, `review.test.tsx`, `role-agenda.test.ts`, `start-failed.test.tsx` |
| Scripts | new: `qa-round3`, `qa-demo-isolation`, `qa-journeys-company`, `qa-journeys-personal`, `perf-ab`; changed: `perf-latency-proxy` |
| Backups, inactive | `ops/backup/` (5 files) |
| Documents | `docs/DECISIONS.md` (D267–D274), `docs/saleem-v2/PROGRESS.md`, `qa/` |
