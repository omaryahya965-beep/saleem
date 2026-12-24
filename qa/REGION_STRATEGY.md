# Where SALEEM runs, and whether to move it

**Recommendation: do not move anything for this deployment. Then measure from real Saudi home and mobile connections.
If those confirm the figures below, move the Supabase project to Europe (Frankfurt or Zurich) as a separate, rehearsed
project.** It is the largest speed gain still available, and code cannot replace it. Nothing was migrated or changed.

## Where each part runs today

| Part | Location | How we know |
|---|---|---|
| Database, data API, Auth, Storage | Sydney, `ap-southeast-2` | **Verified**: the project's deployment report; Supabase runs these in the project's region |
| Entry to the API | Cloudflare, at a location near the visitor, then on to Sydney | **Verified** from response headers |
| Edge Functions | Near the caller, unless pinned | **Verified** from the response header |
| `demo-login` function | Pinned to Sydney, beside the database | **Verified** in the configuration (`VITE_SUPABASE_FUNCTIONS_REGION`) |
| Website files | Vercel's network, nearest location | **Verified** from response headers |
| What Saudi home and mobile users experience | – | **Not verified**: no such measuring points were available |

**Correction to the first round.** Its reports said the API was measured at about 350 ms "from Saudi Arabia". It was
measured from the development computer, which is outside Saudi Arabia. The figure is still used for the simulation,
because it is a plausible upper value for Saudi users (see below).

## Measured from Saudi Arabia

Five measuring points in Saudi data centres (Riyadh three times, Jeddah, Thuwal), 24 December 2026, one network round
trip. Data centres usually have better routes than homes and phones.

| Supabase region | Median | Range | Against Sydney |
|---|---:|---:|---:|
| Sydney (today) | 204 ms | 202–266 | – |
| Singapore | 112 ms | – | −92 ms |
| Stockholm | 105 ms | – | −99 ms |
| Mumbai | 97 ms | 55–100 | −107 ms |
| Frankfurt | 82 ms | 69–107 | −122 ms |
| Zurich | 75 ms | 69–101 | −129 ms |
| Paris | 74 ms | 62–100 | −130 ms |

A published table for Riyadh (WonderNetwork) shows the same order: Sydney 296, Singapore 193, Mumbai 153, Frankfurt 92,
Zurich 85 ms.

Real API requests do not go straight to the region. They enter Cloudflare first, which for four of the five points was
Marseille (53–75 ms away), and travel from there to Sydney. A real round trip today is therefore probably nearer
300–350 ms, and with a European database probably 80–120 ms. This is an **estimate**, not a measurement.

## Which round trips a Saudi user waits for

After both optimization rounds:

| Action | Round trips in a row | Gain from a European database |
|---|---:|---:|
| Demo sign-in until the dashboard has data | 3 | about 0.4–0.7 s |
| Refreshing the dashboard | 1 (last content is shown at once) | small |
| Opening a page prepared in advance | 0–1 | small |
| Opening an advertisement | 1–2 | about 0.1–0.4 s |
| Saving, deciding, uploading | 1–3 | about 0.1–0.7 s |
| Public pages | 0 | none: they do not wait for the database |

The range is 120 ms (measured network difference) to about 230 ms (estimated API path) per round trip.

## Options

| Option | Benefit | Cost | Work | Downtime | Risk |
|---|---|---|---|---|---|
| **A. Stay in Sydney** | None | None | None | None | None |
| **B. New project in Frankfurt or Zurich** | 120–230 ms per round trip, for sign-in and writes too | A second project during the move | High, see below | A planned write stop. Supabase publishes no duration; a rehearsal gives the number | Medium: a step can be forgotten |
| **C. New project in Mumbai** | About 107 ms at the median, but routes from Saudi Arabia differ widely | As B | As B | As B | Medium |
| **D. Read replica in Europe** | Reads only. **Sign-in, writes and server functions called by POST stay in Sydney** | Pro plan, at least Small compute, about $16 a month each | Medium; the app must also tolerate slightly old reads | None | Users may not see their own change at once |
| **E. Pin more functions beside the database** | Functions that make many database calls finish sooner | None | Small, one at a time | None | Low, but AI providers may then be farther away. Needs measuring |
| **F. Vercel region, or proxy the API through Vercel** | None. The site is static, and signed-in answers must not be cached | – | – | – | Adds a hop |

Supabase has no region in the Middle East. Vercel's Dubai region is not in its current list; it would not matter here,
because SALEEM runs no Vercel Functions.

## Why option B is a project of its own

A Supabase project's region cannot be changed. It needs a new project, and these do **not** move with a database backup:
uploaded files, Edge Functions, Auth settings, API keys, secrets, webhooks and the Vault key.

1. Rehearse with a copy. Write down the duration and compare row counts, files and policies.
2. Create the new project; apply the migrations; set up Auth, secrets, functions, the `media` bucket and scheduled jobs.
3. Announce a write stop. Copy the database and the files.
4. Change `VITE_SUPABASE_URL`, the key and `VITE_SUPABASE_FUNCTIONS_REGION` in Vercel, and the Supabase address in the
   Content-Security-Policy if it is listed there. Deploy.
5. Run the smoke suite. Keep the old project unchanged for at least two weeks as the way back.

Expect everyone to sign in again. Moving is cheapest now, before there are many customers and files. Keeping personal
data outside Saudi Arabia is a legal question that applies to Sydney and Europe alike; ask before choosing.

## What to measure first

1. From a Saudi home connection and two mobile networks, open the live site and note the time of three `rest/v1`
   requests in the browser's network panel.
2. If the median is above 200 ms, option B is worth doing. Below 150 ms, stay.

## Sources

- [Supabase regions](https://supabase.com/docs/guides/platform/regions)
- [Changing a project's region](https://supabase.com/docs/guides/troubleshooting/change-project-region-eWJo5Z)
- [Backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Read replicas](https://supabase.com/docs/guides/platform/read-replicas)
- [Regional function calls](https://supabase.com/docs/guides/functions/regional-invocation)
- [Vercel regions](https://vercel.com/docs/regions)
