# Fixes

Numbers refer to [BUG_REPORT](BUG_REPORT.md).

| # | Fix | Main file | Regression test |
|---|---|---|---|
| 1 | The build installs Chromium's libraries on Vercel's image; if that fails it still finishes with the plain shell | `scripts/prerender.mjs` | smoke suite, "is prerendered" |
| 2 | The sign-in retries with a new one-time token when it was cancelled (up to 5 times) | `lib/api/auth.tsx` | `demo-login-retry.test.ts`, `five-visitors-same-role` |
| 3 | Settings are read again immediately before they are written | `features/enterprise/FeaturesPage.tsx` | `stale-settings-are-not-written-back` |
| 4 | No automatic reload while offline; the page shows its error and a retry button inside the app | `lib/offlineChunks.ts` | `offline-chunks.test.ts`, `connection-loss` |
| 5 | One rule: every successful change marks lists, counters and dashboards stale | `lib/api/workState.ts`, `router.tsx` | `qa-perf-cache.test.ts`, `counters-follow-actions` |
| 6 | The form takes the values on screen when "edit" is pressed | `features/promotions/PromotionPage.tsx` | `edit-form-starts-from-current-values` |
| 7 | Polling stops when the check does not exist | `lib/api/hooks.ts` | `unknown-and-foreign-ids` |
| 8 | A thin progress line after 150 ms | `components/layout/NavProgress.tsx` | – (recording) |
| 9 | Skeleton during the redirect | `routes/_app/checks.$id.tsx` | `qa-deep-links` |
| 10 | Lockfile: `ws` 8.23.4, `cross-spawn` 7.1.2 | `package-lock.json` | CI audit |
| 11 | PDF and JSON added to the local bucket's allowed types | `backend/supabase/config.toml` | `qa-walk` |
| 12 | Real path used everywhere; the build stops if React is bundled twice | `frontend/vite.config.ts` | the build itself |
| 13 | Supabase client and app dictionary load after the first screen | `lib/prerender.ts`, `i18n/index.tsx` | `perf-vitals` |
| 14–17 | Colour token, padding, names, `tabIndex` | `styles.css`, landing, pricing and report files | `qa-responsive` (with axe) |
| 18 | One refresh per poll | `components/layout/Notifications.tsx` | – |

Outdated selectors were updated in three walkthrough scripts. No assertion was weakened. In
`rulebook-version.test.ts` only the mock data changed, because findings now arrive inside the run.

## Second round

| # | Fix | Main file | Regression test |
|---|---|---|---|
| 19 | Every page of the answer is read, 4 at a time; a failed page fails the whole list. The audit page shows the newest 1,000 and says so; the export holds everything | `lib/api/allRows.ts` | `qa-round2.test.tsx` |
| 20 | The snapshot is hidden for English from the first paint | `styles.css` | – (browser) |
| 21 | Media addresses are a request of their own and stay valid while the report refreshes | `lib/api/hooks.ts` | `qa-report-media.test.tsx` |
| 22 | The download asks for a fresh address, or reports the failure | `features/personal/PersonalAdPanel.tsx` | – |
| 23 | Always starts from a clean page, and removes a page that holds the home page | `scripts/prerender.mjs` | the script itself |
| 24 | Shown as "too many attempts, try again later" | `features/auth/DemoRolePicker.tsx` | – |
| 25 | Timers of 4 s and more stand still while prerendering | `scripts/prerender.mjs` | – |

**The two skipped backend tests.** One waited for a variable that nothing ever set; it now looks for the running
functions itself, runs and passes. The other was not a test but a notice shown when no database is configured; it is now
a console message.
