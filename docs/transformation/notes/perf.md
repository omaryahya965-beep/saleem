# PERF stream notes (after D249)

Status: done (see `SALEEM_PERFORMANCE_REPORT.md` for method, before/after tables, proposals and open items).

## Commits

- `f66d970` measurement v2 + isolated perf build/preview (`scripts/perf-build-iso.mjs`), preview fallback honours `--outDir`
- `8b0097a` baseline `docs/transformation/perf/before-d249.json`, measurement fixes, `scripts/perf-compare.mjs`
- `e83f3ec` Arabic dictionary split, signed-out visitors skip the Supabase SDK, icons in one chunk, rulebook in one
  round trip, reports reuse cached rulebook/sources/submission, no `auth.getUser()` per membership read, promotions
  list fetched once, `fetchOrgCampaigns`
- `d810e68` query client `clear()` no longer strands mounted screens (demo account switch was stuck forever)
- `9b6edde` critical-path JS metric; `d0021fc` after-measurement; `c550d09` app-only modules out of the main bundle

## Tests (real results)

- `tsc --noEmit -p frontend`: 0 errors on the final code (after c550d09; an earlier run before the i18n entry-module switch was also clean).
- vitest `--maxWorkers=1`: 23 files / 121 tests passed (i18n parity, nav model, results redesign, rulebook status,
  rulebook version, promotions, features, pricing + 15 more files importing i18n / lib/api); after c550d09 the 4 i18n
  files again: 40/40 passed.

## Environment incidents

- C: reached 0 bytes free during the session (not caused by repo files: `.iso` 26 MB, `frontend/dist` 12 MB). A write
  then truncated `frontend/src/i18n/modules.ts` to 0 bytes; it was restored from HEAD at once (`git show`, identical) and
  later writes use temp file + rename. The baseline build (`.iso/perf/dist-before`) was deleted to free space.
- One build OOM (rolldown "memory allocation failed") at ~1.3 GB free; retried at 2.6 GB.
