# Project architecture

SALEEM checks Saudi advertising content before it is published. A user uploads a video, image, PDF or text; the server
transcribes and reads it, compares it with a versioned rulebook, and returns findings with evidence and fixes. Companies
add a review workflow (assign, decide, escalate, conditions, partners); individuals get a personal workspace.

## Parts

| Part | Technology | Where |
|---|---|---|
| Frontend | React 19, TypeScript, Vite 8, TanStack Router (file routes) and Query, Tailwind 4, Radix | `frontend/` → static files on Vercel |
| Data API | Supabase PostgREST: the browser reads tables and calls RPCs directly, row level security decides | `backend/supabase/migrations/` |
| Server code | 12 Supabase Edge Functions (Deno): `account analyze api ask cleanup-media demo-login diagnostics fix internal-rules-draft review-notify studio webhooks-deliver` | `backend/supabase/functions/` |
| Database | PostgreSQL 17: 68 tables, 92 policies, 74 migrations (one is new) | `backend/supabase/migrations/` |
| Storage | Private `media` bucket, signed URLs (60 min); media deleted after 24 h | config + migrations |
| AI | Provider chain with failover, called only from Edge Functions | `functions/_shared/providers/` |
| CI | GitHub Actions on push to `master`: typecheck, lint, tests, audit, build, Deno, e2e | `.github/workflows/ci.yml` |

There is no SSR and no Vercel Function. The build produces static files; `scripts/prerender.mjs` then renders 16 public
routes to HTML. Every other address is served `spa.html` (`frontend/vercel.json`).

## What decides the speed

The database is in Sydney. An API round trip took about 350 ms from the development computer, which is outside Saudi
Arabia; for Saudi users 200–350 ms is likely ([REGION_STRATEGY](REGION_STRATEGY.md)). One request is cheap; requests that
wait for each other are not. The old advertisement page needed six in a row, which is two seconds before any
computation. That is why the work went into removing sequential waves, not into shaving milliseconds off queries.

## A signed-in page load, after the changes

1. Static HTML and chunks from the Vercel CDN.
2. `getSession()` confirms the user (local, no request while the token is valid).
3. `restoreCacheFor(user)` puts back this tab's saved lists, marked stale (`lib/cachePersist.ts`).
4. The route loader starts the page's queries while its code downloads (`lib/warmRoute.ts`, `lib/api/warm.ts`).
5. The screen shows cached data at once and swaps in the server's answer.
6. When home is idle, the first three sections of the user's own navigation are preloaded (`usePreloadSections.ts`).

## Access control (unchanged)

Row level security and `security definer` RPCs remain the authority. The frontend only hides what would be refused. The
one policy that was rewritten keeps its rule term by term ([DATABASE_OPTIMIZATIONS](DATABASE_OPTIMIZATIONS.md)).
