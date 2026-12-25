# Deployment checklist

One small database migration (one function, no table, no row), one Edge Function (`analyze`), then the website. No new secret,
no new service.

1. Quality gate green on the final files ([REGRESSION_RESULTS.md](REGRESSION_RESULTS.md)); one commit; pull request; CI green.
2. The production build variable `VITE_SUPABASE_FUNCTIONS_REGION=ap-southeast-2` is set (Round 3), `ANALYSIS_PROFILE` is **not**.
3. Verify the project, then apply **only** `20261225120000_upload_incomplete_reason.sql`. It works with the old code too.
4. Deploy `analyze` **before** the website: the new website starts a check before the original is stored, and only the new
   function waits for it. The other functions share one changed file (`providers/chain.ts`: the 45 s limit); they keep working
   as they are and get it with their next deployment.
5. Merge; Vercel publishes the website. Check the commit and "PRERENDER COMPLETE: 16/16".
6. Check without a paid request: sign-in, finished report, new-check page, a refused file type, region of the function.
7. For 24 hours look at: failed checks, `upload_incomplete`, use of the fallback model, average cost per check.

## Way back

- Website: promote the previous Vercel deployment. The old website works with the new function.
- Function: deploy `analyze` from `ddbe56a`, **after** the website was put back.
- Migration: can stay; if needed, run the function definition from `20261225100000_never_started_and_overdue.sql` again.
- No data needs repair: the new fields live inside the run's existing JSON column.
