# Vercel

The project is static on Vercel: no functions, so no cold starts, function regions or ISR to tune. In `vercel.json` only
the cache time of public pictures and clips changed ([CACHE_STRATEGY](CACHE_STRATEGY.md)).

| Topic | State | Verified |
|---|---|---|
| Prerendering in the build | was failing silently, fixed | locally in `amazonlinux:2023`, the system Vercel documents: 16 of 16 pages, Chromium installed in 27 s |
| Fallback without Chromium | the build still finishes, with the plain shell | locally, without network |
| `/pricing` served from `pricing/index.html` | expected: files win over rewrites | **only after deployment**; Vercel's documentation does not say it for this exact setting |
| Hashed files cached for a year | already configured | on the live site, read-only |
| Security headers and CSP | already configured | CSP: 0 violations over 61 page loads with the policy from `vercel.json` |

## Prerendering: what you see when it fails

The build was repeated in the system image Vercel documents (`amazonlinux:2023`), with a clean `npm ci` and
`npm run build`:

| Situation | Last line of the build | Build |
|---|---|---|
| Normal (root) | `PRERENDER COMPLETE: 16/16 pages`, 40 s | passes |
| Without root rights | `PRERENDER COMPLETE: 16/16 pages`, 43 s | passes |
| No network for Chromium | `PRERENDER FAILED` in a box, with the reason | passes with the plain shell |
| Same, with `PRERENDER_STRICT=1` | `PRERENDER FAILED` | **fails** |
| Database unreachable | `PRERENDER PARTIAL: only 7 of 16`, each missing page with its reason | passes |

- A page counts only if it has a heading and at least 200 characters, shows no error and no loading state, and still does
  so with JavaScript off.
- The result is published as `/prerender-status.json` with the commit. The smoke suite reads it, so a failure is also
  visible after the deployment.
- To make a failure stop the deployment, set `PRERENDER_STRICT=1` in Vercel. Recommended only after one successful
  deployment, because a short outage of a package server would then block a release.

The build becomes longer (about half a minute here; at worst about 6 minutes if the package servers hang).

Vercel does **not** run migrations, and none were added to the build: a preview build could then change the production
database.
