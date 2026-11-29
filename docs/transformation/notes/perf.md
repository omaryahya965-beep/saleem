# PERF stream notes (after D249)

Status: in progress. Final numbers and proposals go to `SALEEM_PERFORMANCE_REPORT.md`.

## Method

- `scripts/perf-build-iso.mjs <outDir>` (through `isolated-stack.mjs run`): production build + prerender against the
  isolated stack, written to `.iso/perf/…` (never `frontend/dist`). `--preview <outDir> 3300` serves it.
- `scripts/perf-measure.mjs <url> <out.json> 3 --throttle`: v2 of the D242 script (gzip JS, chunk list, CLS sources,
  app mount, demo-ready, rule/report/billing/account-switch journeys, CDP throttling, per-run values, request timings).
- `scripts/perf-compare.mjs before.json after.json`: Markdown tables.

## Findings so far (baseline build = HEAD f66d970 working tree)

- Public pages load 55–70 JS files, ~350 KB gzip: 67 one-icon chunks (lucide), the Supabase SDK (53 KB gz) on the
  critical path of `/login` (route `beforeLoad` → `getSession()`), the Arabic dictionary (~65 KB gz) in `utils`.
- **Bug (FE files):** demo account switch (owner ↔ individual) leaves the dashboard on skeletons forever.
  `qc.clear()` while the new user's queries are in flight cancels them silently; mounted observers stay `pending`.
  Reproduced with query-core alone (`clear` → pending; `resetQueries` → success). Patch proposed in the report.
- `fetchMyMemberships` called `auth.getUser()` (an `/auth/v1/user` round trip) on every call.
- `fetchRulebook` was two sequential round trips.
- Rulebook payload ~950 KB per load (238 rows × all columns); 28 % is columns no screen reads.
- DB: no index needed (active-rulebook query 0.7 ms scan of 250 rows; the cost is JSON building / payload).
