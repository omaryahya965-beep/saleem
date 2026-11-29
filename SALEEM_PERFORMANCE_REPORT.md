# SALEEM performance report (after the D249 redesign, PERF stream)

All numbers are **localhost** numbers (production build served by `vite preview`, isolated Supabase stack on the same
machine). Nothing here is a hosted-project number. The D242 report that preceded this one is summarised at the end.

## Method

| | |
|---|---|
| Build | `node scripts/isolated-stack.mjs run -- node scripts/perf-build-iso.mjs <outDir> [bundle.json]`: `vite build` (RAYON_NUM_THREADS=2) + prerender, pointed at the isolated stack (127.0.0.1:54421), written to `.iso/perf/…`, never `frontend/dist`. Served with `perf-build-iso.mjs --preview <outDir> 3300`. |
| Script | `scripts/perf-measure.mjs` v2 (Playwright Chromium, 1440×900, one browser): `node scripts/perf-measure.mjs http://localhost:3300 <out.json> 3 --throttle`. Tables: `node scripts/perf-compare.mjs <before> <after>`. |
| Cold loads | `/`, `/individuals`, `/pricing`, `/login`, `/rules`, `/rules/<code>` (code discovered from the rulebook: `CNT-01`). Median of 3. App mounted (first child in `#root`), FCP, LCP, CLS (with the shifting nodes), JS files and bytes (raw and gzip, computed from the response bodies), JS loaded **before the app mounted** (added late, see Limits), API requests and duplicates; `/login`: time until the one-click demo is clickable. |
| Journeys | One-click demo login as **owner** and **individual**, then sidebar clicks (ads, new ad, queue or Studio, rulebook, billing, settings), open a rule (`/rules/<code>`), open an ad report, back to the dashboard, workspace switch (when the user has more than one workspace), **account switch** (owner ↔ individual through the demo switcher). Per step: click → URL, click → main content rendered (no skeleton / `aria-busy` / route-pending), click → network quiet for 500 ms, API requests, duplicates (same method + URL + body); a 15 s cap marks a step **stuck**. Median of 3; every run is kept in `_runs`, every request with its start offset in `_api`. |
| Throttled | CDP: 150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up, 4× CPU slowdown. Cold loads of `/`, `/login`, `/rules`, `/pricing` and a short owner journey. 2 runs; the reported value is the slower of the two. |
| i18n check | Every page and journey also records Arabic keys looked up before the app half of the dictionary arrived (`window.__saleemI18nEarly`, see "What changed"). |
| Files | `docs/transformation/perf/before-d249.json` (HEAD `f66d970`: the D249 code + PERF tooling only), `after-d249.json` (`e83f3ec` + `d810e68`), `final-d249.json` (`c550d09`; cold loads and throttled re-measured, journeys copied from `after-d249.json` because the code they exercise did not change). |

**Limits (read before the numbers).**

- Localhost: network latency is near zero unthrottled, so **request counts and stuck/not-stuck are the robust
  numbers**; milliseconds are indicative. Each saved round trip is worth roughly 50–150 ms on a real connection.
- The machine was shared with other agents. Free commit memory swung between 0.4 and 2.7 GB and the C: drive reached
  0 bytes free during the session. Paint timings moved by up to 2× between sessions with the same code (the `final`
  run, made with about 0.5 GB free, shows LCP 280–400 ms where `after` showed 160–180 ms for code that differs only by
  three small eager chunks). **Compare `before` with `after` (taken about an hour apart under similar load); use
  `final` for bytes and files.**
- "JS before mount" was added after the baseline build had to be deleted to free disk space, so it has no browser
  "before" value. The build analysis (entry chunk closure) gives the before/after comparison for bytes instead.
- Not measured: hosted project, INP / long tasks, upload and analysis start (the isolated stack has the AI keys blanked,
  analysis fails fast by design), organisation-to-organisation switching (no demo persona has two workspaces: the step
  is reported "n/a").

## Results

### Build (bundle analysis, gzip computed from the built files)

| | Before (`f66d970`) | After (`c550d09`) |
|---|---|---|
| JS files in the build | 194 | 132 |
| Entry chunk + its static imports (what every page loads first) | 12 files, 812 KB raw, **252 KB gzip** | 12 files, 692 KB raw, **217 KB gzip** (−14 %) |
| `utils` chunk (Arabic dictionary + tailwind-merge) | 325 KB raw, 94 KB gzip | 174 KB raw, 50 KB gzip |
| App half of the dictionary (`ar-app` + `me` / `engine` / `flow`), loaded on idle or before an app page | in the main bundle | 159 KB raw, 46 KB gzip, separate chunks |
| Icons (`lucide-react`) | 67 one-icon chunks | 1 chunk, 35 KB raw, 11 KB gzip |

### Cold page loads (median of 3, before → after)

| Page | App mounted, ms | LCP, ms | CLS | JS files loaded | API requests | Early i18n keys |
|---|---|---|---|---|---|---|
| `/` | 457 → 295 (−35 %) | 196 → 172 | 0.0013 → 0.0002 | 67 → 32 | 2 → 2 | 0 → 0 |
| `/individuals` | 440 → 317 (−28 %) | 200 → 180 | 0.0013 → 0.0002 | 70 → 34 | 1 → 1 | 0 → 0 |
| `/pricing` | 434 → 266 (−39 %) | 204 → 160 | 0.0013 → 0.0002 | 55 → 30 | 1 → 1 | 0 → 0 |
| `/login` | 444 → 270 (−39 %) | 208 → 168 | 0.0019 → 0.0008 | 60 → 32 | 0 → 0 | 0 → 0 |
| `/rules` | 489 → 288 (−41 %) | 224 → 172 | 0.0149 → 0.0138 | 68 → 35 | 4 → 4 | 0 → 0 |
| `/rules/CNT-01` | 289 → 166 (−43 %) | 384 → 232 | 0.0148 → 0.0138 | 69 → 36 | 4 → 4 | 0 → 0 |

`/login`: one-click demo clickable **1117 → 340 ms (−70 %)**. Total JS bytes per page are unchanged (≈ 350–368 KB
gzip) because the deferred parts (the app half of the dictionary, the Supabase SDK on idle) still download within the
measured window; what changed is what the page waits for. In `final` (`c550d09`) the JS loaded **before the app
mounted** is 304 KB gzip / 27 files on `/login` and 303–320 KB gzip / 26–31 files on the other public pages (no browser
"before" value, see Limits). The D242 `/rules` CLS fix (0.638 measured then, fix never re-measured) is confirmed:
0.0149 before this pass.

### Throttled cold loads (150 ms RTT, 1.6 Mbit/s, 4× CPU)

| Page | App mounted, ms: before → after (→ final) | Demo clickable, ms | JS files | CLS |
|---|---|---|---|---|
| `/` | 6969 → 6156 (→ 3250) | — | 67 → 31 | 0.0028 → 0.0017 |
| `/login` | 6877 → 5990 (→ 2942) | 7542 → 6792 (→ 4199) | 60 → 32 | 0.0034 → 0.0023 |
| `/rules` | 6730 → 6612 (→ 3246) | — | 68 → 35 | 0.0164 → 0.0154 |
| `/pricing` | 6573 → 5692 (→ 2876) | — | 55 → 30 | 0.0028 → 0.0017 |

Mounting got 2–13 % faster before → after and about half again in `final`, but `final` also shows FCP/LCP **slower** by
40–110 % (FCP does not depend on app JS: the pages are prerendered and the scripts are low priority), so the `final`
throttled timings carry machine noise and are not claimed as an improvement. FCP / LCP before → after, ms: `/`
2032 → 2368 / 7272 → 6480, `/login` 2036 → 2288 / 2360 → 2656, `/rules` 1980 → 2804 / 2204 → 3500, `/pricing`
2024 → 2232 / 2304 → 2564: within this machine's run-to-run spread, not attributed to the changes in either direction.

### Journeys (median of 3, before → after; ready = click → main content rendered)

**Owner (organisation)**

| Step | Ready, ms | API requests | Duplicates | Stuck runs |
|---|---|---|---|---|
| Demo login → home | 230 → 246 | 13 → 12 | 0 → 0 | — |
| Ads list | 39 → 28 | 7 → 4 | **3 → 0** | — |
| New ad | 52 → 35 | 8 → 8 | 0 → 0 | — |
| Review queue | 46 → 44 | 7 → 7 | 0 → 0 | — |
| Rulebook | 207 → 27 | 5 → 5 (2 sequential rounds → 1) | 0 → 0 | — |
| Billing | 47 → 41 | 2 → 2 | 0 → 0 | — |
| Open a rule (`/rules/CNT-01`) | 96 → 53 | 0 → 0 | 0 → 0 | — |
| Open an ad report | 65 → 60 | 4 → 4 | 0 → 0 | — |
| Back to dashboard | 49 → 37 | 0 → 0 | 0 → 0 | — |
| **Account switch → individual** | **never (15 s cap) → 359** | 14 → 31 | 5 → 10 | **3/3 → 0/3** |

**Individual (creator)**

| Step | Ready, ms | API requests | Duplicates | Stuck runs |
|---|---|---|---|---|
| Demo login → home | 300 → 279 | 16 → 15 | 0 → 0 | — |
| My ads | 35 → 31 | 0 → 0 | 0 → 0 | — |
| New ad | 51 → 36 | 1 → 1 | 0 → 0 | — |
| Studio | 48 → 33 | 0 → 0 | 0 → 0 | — |
| Rulebook | 49 → 30 | 4 → 4 | 0 → 0 | — |
| Billing | 43 → 30 | 0 → 2 ¹ | 0 → 0 | — |
| Settings | 91 → 34 | 2 → 0 ¹ | 0 → 0 | — |
| Open a rule | 92 → 58 | 0 → 0 | 0 → 0 | — |
| Open an ad report | 64 → 58 | **12 → 8** (rulebook and sources no longer re-downloaded) | 1 → 0 | — |
| Back to dashboard | 70 → 62 | 0 → 0 | 0 → 0 | — |
| **Account switch → owner** | **never (15 s cap) → 434** | 15 → 28 | 5 → 8 | **3/3 → 0/3** |

¹ Billing and settings share the plan catalogue and billing history; whichever is opened first fetches them.

Throttled owner journey (2 runs each, before → after → final, ms): login → home 1097–1157 → 1045–1323 → 969–1159; ads
list 241–280 → 259–420 → 199–262; dashboard revisit 290–310 → 274–432 → 209–335. The spread inside one session is as
large as the differences, so no throttled journey change is claimed.

**Account switch.** Before this pass the dashboard stayed on skeletons forever after a demo account switch, in both
directions, in every run (the data arrived; the screen never showed it). Cause: `queryClient.clear()` silently cancels
in-flight queries, and a mounted screen that has already asked for the new user's data stays `pending` (reproduced with
`@tanstack/query-core` alone: stock `clear()` → `pending` forever). Fixed in the query client (`d810e68`). The switch now
completes in about 0.35–0.45 s, but makes 28–31 requests with 8–10 duplicates because the cache is reset twice (the
switcher and the shell both clear): proposal FE-1 removes one.

### Database

No index migration. `EXPLAIN (ANALYZE, BUFFERS)` on the isolated DB: the active-rulebook query is a 0.7 ms sequential
scan of 250 rows (238 returned); `json_agg` of those rows takes 7 ms, and `pg_stat_statements` shows a 14.6 ms mean over
41 calls for the PostgREST statement. The cost is building ~950 KB of JSON, not finding rows. Every app table on the
isolated stack has at most 60 rows, so no index can be justified with evidence here (proposal REG-1 addresses the
payload).

## What changed (PERF-owned files)

| Commit | Change | Measured reason |
|---|---|---|
| `e83f3ec`, `c550d09` | **Arabic dictionary split.** `i18n/split.ts` lists 74 namespaces that only signed-in screens use; the `saleem-i18n-split` plugin (`vite.config.ts`) turns `i18n/ar-eager.ts` into `ar.json` minus those and `i18n/ar-app.ts` into only those; the `me`, `engine`, `flow` modules load with the app half (`modules.ts`; `arModules` is `/* @__PURE__ */` so the build drops it). The app half loads on browser idle after the first paint and, through a root route loader (`router.tsx`), before any non-public page renders, in parallel with that page's own code. `ar.json` stays one file and the only source of truth; vitest and tools see the whole file (both entry modules re-export it where the plugin does not run), so the parity tests are unchanged. New namespaces default to eager. A key looked up early re-renders once the half lands and is recorded: **0 such keys** on every page and journey. RTL first paint is unchanged (prerendered HTML, Arabic default). The public set was checked against the full module list of every public route chunk (no app-only namespace used). | `utils` 94 → 50 KB gzip; the dictionary was ~65 KB gzip of every public page's first JS. |
| `e83f3ec` | **Icons in one chunk** (`vendor-icons`, `vite.config.ts`). | 67 one-icon chunks, ~35 requests per public page; files per page 55–70 → 30–36. |
| `e83f3ec` | **Signed-out fast path** (`lib/api/auth.tsx`): with no stored session (`sb-*-auth-token`) and no auth tokens or code in the URL, `getSession()` answers "signed out" without loading the Supabase client; `AuthProvider` is ready at once, loads the client on idle and subscribes as soon as anyone loads it; an unchanged session no longer re-renders the tree. With a session, behaviour is unchanged. | `/login`'s `beforeLoad` awaited the SDK. **Limited effect today:** the `_app` layout still imports the SDK statically (FE-5), so it stays on the critical path until that lands. |
| `e83f3ec` | **Rulebook in one round trip** (`fetchRulebook`): the active version and its rules are read in parallel (embedded-relation filter) and narrowed to that version as before; no active version → every rule, as before. | Two sequential requests on every rulebook load (owner rulebook click 207 → 27 ms ready). |
| `e83f3ec` | **Reports reuse cached reference data** (`useReport` → `fetchReport(id, shared)`): rulebook and sources come from the same per-user cache entries as the rulebook screens (fresh 10 min); the submission row joins the status poll's in-flight request. A historical report still loads its own version's rules. | Each report open re-downloaded the active rulebook (~950 KB uncompressed locally) and the sources: 12 → 8 requests, duplicate gone. |
| `e83f3ec` | `fetchMyMemberships`: user id from the local session instead of `auth.getUser()` (the server still validates the token; RLS still limits the rows). | One `/auth/v1/user` round trip per call: login 13 → 12 and 16 → 15 requests. |
| `e83f3ec` | `pk.promotions` leaves empty filters out of the cache key. | The ads list ran the same 3 requests twice: 7 → 4 requests, duplicates 3 → 0. |
| `e83f3ec` | `fetchOrgCampaigns(orgId)` (key `["org", id, "campaigns"]`, refreshed by every existing `["org", id]` invalidation) for FLOW-1. | — |
| `d810e68` | **Query client `clear()`** (`AppQueryClient`, `router.tsx`): inactive queries removed, on-screen queries emptied and refetched with the current session; no result of the previous user survives (as before). | Account switch stuck in 6/6 runs → 0/6. |
| `f66d970`, `8b0097a`, `9b6edde` | Tooling: `scripts/perf-build-iso.mjs`, `scripts/perf-measure.mjs` v2, `scripts/perf-compare.mjs`; `vite preview` fallback honours `--outDir`; the opt-in bundle report lists up to 400 modules per chunk. | — |

Already in place and kept: route-level code splitting (`autoCodeSplitting`), `defaultPreload: "intent"`, `staleTime`
30 s, the cache clear on user change. Data isolation: every new cache use is the per-user React Query cache, which is
cleared (now reset) when the user changes; nothing is cached at module level across users.

## Proposals for files PERF does not own (exact patches)

**FE-1 (high): one cache reset per account switch.** `frontend/src/components/layout/WorkspaceSwitcher.tsx`,
`switchDemo`. The shell already clears on every user change (`SiteShell.tsx`, effect on `user?.id`) and
`AppQueryClient.clear()` now resets safely, so the second clear only doubles the requests (28–31 requests, 8–10
duplicates per switch):

```diff
       await signInAsPersona(p);
       picker.setOrgId(p === INDIVIDUAL_DEMO ? PERSONAL : "");
-      qc.clear();
       void navigate({ to: "/dashboard" });
```

**FE-2: keep workspace-independent reference data across a workspace switch.** Same file:

```diff
-const KEEP = ["orgs", "my-memberships", "personal-workspace", "is-admin"];
+const KEEP = ["orgs", "my-memberships", "personal-workspace", "is-admin", "rulebook", "rule-packs", "sources", "plan-catalog"];
```

Same user, same RLS; these do not depend on the workspace (organisation-specific keys such as `org-rule-packs` still
go). Today a switch drops and re-downloads the rulebook (~950 KB uncompressed locally).

**FE-5 (high, larger): keep the Supabase SDK off the public critical path.** `components/layout/SiteShell.tsx`
statically imports `useOrgSettings` (`lib/api/promotions`), `useOrgPicker` (→ `lib/api/features`, `lib/api/personal`)
and `useIsAdmin`; the first three import `@/lib/supabase`, so `vendor-supabase` (208 KB raw, 53 KB gzip) loads before
every public page and `/login` can mount (measured in `final`: it is part of the 304 KB gzip loaded before mount on
`/login`). Suggested: for a signed-out visitor `SiteShell` renders `PublicLayout` directly, and the signed-in shell (the
part that calls `useOrgPicker`, `useOrgSettings`, `useQueueBadge`, `useAppNav`) moves into a component loaded with
`lazy(() => import("./SignedInShell"))`, rendered only when `useAuth().user` is set. The PERF fast path in
`lib/api/auth.tsx` then keeps the SDK off the first paint (it still loads on idle, ready for the sign-in).

**FLOW-1: the new-ad page reads only campaigns.** `frontend/src/features/submissions/NewCheckPage.tsx` runs `fetchOrg`
(5 queries: organisation, members, invites, campaigns, 200 submissions) to list campaigns (owner → New ad: 8 requests,
5 of them from `fetchOrg`):

```diff
-import { errorCode, fetchMyOrgs, fetchOrg } from "@/lib/api/features";
+import { errorCode, fetchMyOrgs, fetchOrgCampaigns } from "@/lib/api/features";
@@
-  const orgDetail = useQuery({
-    queryKey: ["org", orgId],
-    queryFn: () => fetchOrg(orgId),
-    enabled: Boolean(orgId),
-  });
+  const orgCampaigns = useQuery({
+    queryKey: ["org", orgId, "campaigns"],
+    queryFn: () => fetchOrgCampaigns(orgId),
+    enabled: Boolean(orgId),
+  });
@@
-  const campaign = orgDetail.data?.campaigns?.find((c) => c.id === campaignId);
+  const campaign = orgCampaigns.data?.find((c) => c.id === campaignId);
@@
-                              {(orgDetail.data?.campaigns ?? []).map((c) => (
+                              {(orgCampaigns.data ?? []).map((c) => (
```

**REG-1: rulebook payload.** `fetchRulebook` selects `*`: ~950 KB of JSON per load locally (uncompressed; a hosted
project compresses it to roughly a tenth). Columns no browser code reads today (`grep` of `frontend/src`):
`source_verification_notes` (~152 KB per 250 rows), `source_evidence` (~99 KB), `change_reason` (~17 KB),
`csv_activation_status`, `possible_duplicate_of`, `deterministic_check`; `llm_instructions` (~81 KB) is read only by the
admin rulebook editor, which has its own query. If REG confirms none of them will be shown in the rulebook or report UI,
`fetchRulebook` (a PERF file) switches to an explicit column list without them: about −28 % of the payload, −36 % with
`llm_instructions`.

**COORD-1: individual demo login** (`backend/supabase/functions/demo-login/index.ts`, `individualSession`): about 25
sequential database/auth calls before the token is returned, including `purgeExpired` (which can erase up to 10 expired
accounts inline) and 3 sequential calls per copied sample ad. Suggested: run the purge after responding
(`EdgeRuntime.waitUntil(purgeExpired(db))`), read the template's versions with one `.in("id", ids)` query and insert the
copies with two bulk inserts, and insert `demo_sessions` + `audit_events` with `Promise.all`. Locally the individual demo
login is 279–300 ms to home against 230–246 ms for the owner; on a hosted project every one of those calls is a network
round trip.

## Open items

- FE-1, FE-2, FE-5, FLOW-1, REG-1, COORD-1 above (not applied: other streams' files).
- Throttled timings need a quiet machine (or a dedicated runner) to be trustworthy; under throttling only file counts
  and bytes are firm here.
- Still in the entry chunk: `sonner` (~52 KB raw), Radix tooltip / dialog and Floating UI (a 17 KB gzip chunk), through
  `__root.tsx` and the `@/components/ui` barrel (FE files). Worth a look after FE-5.
- Not measured: hosted project, INP / long tasks, upload and analysis start, organisation-to-organisation switching (no
  demo persona has two workspaces).

## Previous report (D242), for comparison

Where the method matches (same PerformanceObserver LCP/CLS, cold load at 1440×900): `/rules` CLS was 0.638 in the D242
"after" run and its fix was never re-measured; this pass measures 0.0149 (before) and 0.0138 (after): **confirmed
fixed**. `/login` LCP 376 ms (D242) → 208 ms (before this pass) → 168 ms (after), on different code (the redesign landed
in between). Not comparable: D242 counted JS from `content-length` (now: response bodies, raw and gzip), its API counts
included CORS preflights (now excluded), and its journeys measured click → network quiet for 400 ms (now: click →
content rendered, then 500 ms quiet). D242's suggested next steps "split the Arabic dictionary" and "measure on a
throttled profile" are done here; "lazy-load the demo picker" was done by ENTRY in D249.
