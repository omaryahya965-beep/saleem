# Regression results

Date: 2026-12-24, second round. Everything ran locally on the isolated stack with the deterministic AI provider, after
the last code change.

| Check | Passed | Failed |
|---|---|---|
| TypeScript | 0 errors | 0 |
| ESLint | 0 errors, 46 warnings (old kinds) | 0 |
| Frontend unit tests (55 files) | 304 | 0 |
| Backend tests (32 files) | 435, **0 skipped** | 0 |
| Database tests, pgTAP (38 files) | 301 | 0 |
| Playwright e2e: Arabic desktop, English desktop, Arabic mobile | 66 | 0 |
| The same 66 as GitHub runs them, without a database | 66, after note 6 | 0 |
| Browser behaviour, `qa-functional.mjs` | 12 | 0 |
| Deep links | 14 | 0 |
| Deno check, all functions | pass | 0 |
| Deterministic AI evaluation | 36 of 36 expected findings | 0 |
| Content security policy, with a real upload and its report | 61 page loads, 0 violations | 0 |
| Layout at 13 widths, Arabic and English: Chromium, Firefox | 936 | 0 |
| Same, WebKit | 468 checks | see note 1 |
| `npm audit --omit=dev` | 0 vulnerabilities | 0 |
| Clean `npm ci` and `npm run build` in `amazonlinux:2023` | 16 of 16 pages prerendered, 35 s | 0 |
| Smoke suite, local | 18 | 3, see note 2 |

Checked by hand in a browser for this round:

- Failed download of the messages file or of the signed-in frame: the page stays and recovers.
- Going back to a long list, the rulebook and an advertisement: same position as before.
- Links in a prerendered page work before the app has loaded.
- English visitors do not see the Arabic snapshot.
- The smaller fonts look the same on the home and pricing pages.

## Notes

1. WebKit's messages are requests cancelled when the script moved to the next page. The pages themselves passed.
2. Security headers and cache times are sent by Vercel, not by the local server. The cache rules were checked with
   Vercel's own routing library; the headers pass on the live site.
3. No test was removed or weakened. One test got a longer time limit, because it loads the whole app and timed out when
   four other checks ran beside it.
4. Production was only read, in the first round.
5. Earlier in this work and not repeated: the page sweep (156 loads), the pricing buttons (9) and the four walkthroughs.
6. The first run without a database failed in 9 places: the offline test data (`scripts/mock-auth.mjs`) still answered in
   the shape from before the first round. The data was corrected, not the tests.
