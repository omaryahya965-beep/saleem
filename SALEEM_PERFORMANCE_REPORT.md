# SALEEM performance report (transformation, D242)

## Method

| | |
|---|---|
| Tool | `scripts/perf-measure.mjs`: Chromium (Playwright) against a **production build** served by `vite preview`, built against the isolated Supabase stack. The same script, machine and stack were used for both runs. |
| Runs | median of 3 per metric |
| Cold page loads | `/`, `/rules`, `/login`, `/pricing` at 1440×900: TTFB, DOMContentLoaded, LCP, CLS, JS loaded, request counts, API requests and duplicates |
| Journeys | one-click demo login (owner, reviewer, individual), then a click on each of the first six sidebar entries and a dashboard revisit. Measures click → URL change and click → network settled (400 ms quiet), plus API requests per step. |
| Baseline | commit `05c9c54` (master + D227/D228, before the transformation), from a detached worktree: `docs/transformation/perf/baseline-05c9c54.json` |
| After | the transformation branch at D242: `docs/transformation/perf/after-d242.json` |

**Limits of this method:**

- Everything runs on localhost, so network latency is near zero. **Request counts are the meaningful number**; each
  saved Supabase round trip is worth roughly 50–150 ms on a real connection.
- The `nav-dashboard` first-click value (≈ 5 s) is a script artefact (clicking the page already open) and is ignored.
- JS sizes are counted from `content-length`, which the preview server may report compressed, so the JS column is
  noisy.
- No throttled-network, INP or long-task profiling was done.

## Results

**Demo login and navigation** (API requests; time = click → settled):

| Journey | Baseline | After | Change |
|---|---|---|---|
| Owner demo login: API requests | 22 (4 duplicates) | 18 (0 duplicates) | −18 %, no duplicates |
| Owner login → usable | 356 ms | 347 ms | ≈ |
| Owner → New ad | 23 req, 162 ms | 14 req, 140 ms | −39 % requests |
| Owner → Rulebook | 22 req, 259 ms | 12 req, 144 ms | −45 % requests, −44 % time |
| Owner → back to dashboard | 21 req, 145 ms | 5 req, 79 ms | −76 % requests |
| Reviewer demo login | 20 req (4 dup), 355 ms | 16 req (0 dup), 320 ms | −20 % |
| Reviewer → Rulebook | 8 req, 207 ms | 5 req, 107 ms | −48 % time |
| Reviewer → Disclaimers | 10 req, 98 ms | 2 req, 77 ms | −80 % requests |
| Individual demo login | 20 req (4 dup), 465 ms | 16 req (0 dup), 446 ms | −20 % |
| Individual → New ad | 11 req | 1 req | −91 % |
| Individual → Rulebook | 8 req, 209 ms | 4 req, 98 ms | −53 % time |
| Individual → back to dashboard | 14 req, 104 ms | **0 req, instant** | served from cache |

**Cold page loads:**

| Page | LCP (before → after) | CLS (before → after) | API requests (before → after) |
|---|---|---|---|
| `/` | 488 → 488 ms | 0.040 → 0.042 | 0 → 2 (live coverage, plan catalogue) |
| `/rules` | 380 → 384 ms | 0.014 → **0.638** (fixed afterwards, see below) | 6 → 4 |
| `/login` | 312 → 376 ms | 0.001 → 0.001 | 0 → 0 |
| `/pricing` | baseline: page did not exist (SPA 404) | 0.007 | — → 1 |

## What changed

1. **Query freshness (main win).** The query client defaults to `staleTime: 30 s` (`frontend/src/router.tsx`). Going
   back to a page reuses cached data instead of refetching everything. Mutations still invalidate what they change,
   processing screens keep polling, and the whole cache is cleared when the signed-in user changes, so no data leaks
   between demo personas.
2. **No duplicate requests at login.** The 4 duplicate requests per demo login disappeared with the shell and query
   changes (measured 4 → 0 for all three personas).
3. **Rulebook loading.** One shared data layer serves the three rulebooks (D237), and the 264 KB static fallback
   catalogue is gone from the bundle.
4. **Rulebook layout shift.** The "after" run showed CLS 0.64 on the public `/rules`: the loading placeholder was short
   and the footer jumped when the rules arrived. Both loading placeholders now reserve the viewport height
   (`features/rulebook/parts.tsx`, `RulebookPage.tsx`). **This fix was made after the measurement and has not been
   re-measured** (see "Not measured").

## Regressions and honest notes

- **`/login` JS** (642 → 821 KB measured, noisy) and **LCP** (312 → 376 ms): the login page now renders in the public
  chrome, and the Arabic dictionary grew with the new feature modules (the `utils` chunk went from 260 to 287 KB).
  Not optimised further.
- **Home page** makes 2 API requests where it made 0 before. They are the live coverage and plan catalogue sections,
  which replace invented or hardcoded content and are deferred, without affecting LCP.

## Not measured, or not achieved

- **Re-measurement after the CLS fix.** A second production build was not possible: the machine had about 0.2–1.4 GB
  of free commit memory, and rolldown and Playwright ran out of memory several times. The fix is small and
  deterministic (reserved height), but its effect is unmeasured.
- Throttled 3G/4G profiles, INP and long tasks, and React re-render profiling.
- Workspace switching latency (the script does not switch organisations) and the latency of the demo-login Edge
  Function on a hosted project.

## Suggested next steps

- Split the Arabic dictionary by route namespace (the `utils` chunk carries ar.json).
- Lazy-load `DemoRolePicker` and the auth forms.
- Prefetch the dashboard queries during the demo-login redirect.
- Measure on a throttled profile and against the hosted project.
