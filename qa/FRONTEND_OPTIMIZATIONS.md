# Frontend optimisations

| Change | Effect | Where |
|---|---|---|
| Related rows are read in one request (embedded selects) | advertisement 6 waves → 1–2, queue 3 → 1 | `lib/api/promotions.ts`, `review.ts`, `data.ts`, `personal.ts` |
| Page data starts on hover, focus or touch, and while the page's code downloads | first visit −48% to −95% | `lib/warmRoute.ts`, `lib/api/warm.ts` |
| The first three sections of the user's own menu load when home is idle; not with data saver or 2G | queue and lists open at once | `components/layout/usePreloadSections.ts` |
| Lists survive a refresh, for the same user and tab | refresh −75% to −80% | `lib/cachePersist.ts` |
| Unused queries are kept for 30 minutes (was 5) | instant return after a while | `router.tsx` |
| The workspace is chosen before the memberships arrive, from this browser's last choice | one wave less | `features/libraries/workspace.ts` |
| Supabase client and app dictionary load after a public page's first screen | 92 KB less competition | `lib/prerender.ts`, `i18n/index.tsx` |
| Prerendered pages load their scripts at low priority | earlier first content on phones | `scripts/prerender.mjs` |
| Progress line on slow navigation | visible reaction after about 170 ms | `components/layout/NavProgress.tsx` |

Tried and dropped: a pending screen for every route (React keeps the old page during the transition, so it never
showed), and proxying the API through Vercel (preflight requests take about 16 ms and are cached for an hour).

No dependency was added. The entry file grew from 90.6 to 91.4 KB before compression.

## Second round

| Change | Effect | Where |
|---|---|---|
| The signed-in frame, menus and messages are separate files | about 190 KB less before `/pricing` can be used | `components/layout/AppFrame.tsx`, `ui/Toaster.tsx` |
| Fonts contain only the characters the app uses | 117 KB in total | `src/fonts`, `scripts/subset-fonts.mjs` |
| Plans and coverage figures are kept in the prerendered page | the cards do not empty when the app takes over, so no late largest paint | `lib/prerender.ts` |
| Snapshot links work before the app has loaded | navigation is possible from the first paint | `scripts/prerender.mjs` |
| Personal dashboard cards come from the list's own request | two rounds less at sign-in | `lib/api/personal.ts` |
| The company role's workspace arrives with the session | one round less at sign-in | `lib/api/auth.tsx` |
| Signed-in pages ask for all common files at once | shorter chain on a refresh | `scripts/prerender.mjs` (`spa.html`) |
| Tabs, rulebook rows and lists appear one frame after the tap | see [PERFORMANCE_COMPARISON](PERFORMANCE_COMPARISON.md) | `lib/firstPaint.ts` |
| Report findings do not wait for media addresses or the previous version | one or two rounds less for uploads and for version 2 and later | `lib/api/data.ts` |
| One answer to a group of findings is sent in parallel | 5 findings: one round instead of 5 | `features/reports/IssueList.tsx` |
| Search in the advertisement list waits 250 ms after typing and keeps the old rows meanwhile | one request per word, no flicker | `features/promotions/PromotionsListPage.tsx` |
| Audit, analytics, new check and the correction page also load ahead | one round less | `lib/api/warm.ts` |

Considered and left out: WebP versions of the sample pictures (small gain), further splitting of files (more round trips),
and replacing the 20 s notification poll with a live connection (new infrastructure).
