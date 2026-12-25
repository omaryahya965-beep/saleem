# Remaining issues

> **After round 3 (25 December 2026):** the current list of open points and decisions is in
> [ROUND_3_REPORT](ROUND_3_REPORT.md#still-open). Points A to E below still apply, except E, which is done. The rest of this page is
> the state after round 2.

No known blocker. The 11 issues of the first round were each looked at again; this is where they stand.

## The 11 issues of the first round

| # | Issue | State | What was done, or why not |
|---|---|---|---|
| 1 | Prerendering not proven on Vercel | **smaller** | Repeated in Vercel's documented build image under five conditions. A failure is now impossible to miss ([VERCEL_OPTIMIZATIONS](VERCEL_OPTIMIZATIONS.md)). Only a deployment proves the rest. |
| 2 | Demo sign-in took 1.8–1.9 s | **fixed** | 1.35 s (owner) and 1.40 s (individual) under the same conditions. The company roles need the new `demo-login`; without it they stay at about 1.7 s. |
| 3 | The database is far away | **your decision** | Compared in [REGION_STRATEGY](REGION_STRATEGY.md). Nothing was moved. |
| 4 | Phone `/pricing` paint and late reaction to taps | **fixed** | Largest paint 3.5 → 1.3 s; taps answered after 2.3 s instead of 3.5 s, earlier than in the original (2.8 s). The other public pages improved the same way. |
| 5 | Rulebook and information tab blocked slow devices | **fixed** | On a very slow device: rulebook 1.2 → 0.5 s, information tab 0.6 → 0.2 s. It is still one flat list. On an ordinary slow phone everything is under 0.1 s. |
| 6 | At most 20 demo sign-ins per network and hour | **your decision** | Numbers and steps in [DEMO_EVENT_READINESS](DEMO_EVENT_READINESS.md). No setting was changed. |
| 7 | Counters stopped at 1,000 advertisements | **fixed** | Also the review queue (200) and the audit export (1,000). |
| 8 | A visible list was requested twice after some actions | **fixed** | The central rule does it once. |
| 9 | Spoken names differed from the visible text | **fixed** | Evidence, workspace and notification buttons. The checking tool still names the workspace button in English, because of the decorative first letter in its picture; the spoken name holds the visible name and role. |
| 10 | Advisories in development tools | **left** | None reaches the product (`npm audit --omit=dev`: 0). They are in the test runner and linter. npm stops with an internal error when asked to update them in this lockfile, so the whole lockfile would have to be made again; do that on its own, not with a release. |
| 11 | Real AI, email, outside webhooks, physical iPhones, many real users | **left** | Each needs money, real recipients, hardware or the live system. Test by hand; see [QA_COVERAGE_MATRIX](QA_COVERAGE_MATRIX.md). |

## Still open

| # | Issue | Impact | Suggestion |
|---|---|---|---|
| A | No speed was measured from inside Saudi Arabia, nor on a Saudi mobile network | The simulated 330 ms may be too high or too low | Run the smoke suite from there after the deployment |
| B | The advertisement list shows the newest 200 | Older ones are found by search and filters, not by scrolling | Add "load more" when a customer has that many |
| C | An uploaded clip's address is valid for one hour | A clip left open longer stops loading until the page is refreshed or visited again | Accept |
| D | On a very slow device, opening the rulebook, an advertisement or the list still blocks for 0.4–0.5 s | See the interaction table in [PERFORMANCE_COMPARISON](PERFORMANCE_COMPARISON.md) | Accept; an ordinary slow phone stays under 0.1 s |
| E | The first sign-in to each company demo role after `demo-login` is deployed is not faster yet | One visitor per role | Sign in to each role once yourself |
