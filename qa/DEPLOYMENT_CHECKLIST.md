# Deployment checklist: round 3

What changed and why: [ROUND_3_REPORT](ROUND_3_REPORT.md). One migration, one merge. **No Edge Function, secret or setting changes.**

| Step | What it brings | If you skip it |
|---|---|---|
| 1 Migration `20261225100000` | Samples no longer fail, one overdue rule on the server | Samples keep failing after 10–15 minutes |
| 2 Merge the code | Everything else | – |

The order is safe either way: the old site works with the new functions, and the new site with the old ones. Do the migration
first, so that new visitors get working samples at once.

## 0. Before

- [ ] Read `git status` and the open decisions in [ROUND_3_REPORT](ROUND_3_REPORT.md).
- [ ] `npm ci`, `npm run lint`, `npm test`, `npm run build`. The build must end with `PRERENDER COMPLETE: 16/16 pages`.
- [ ] In Vercel, note which deployment is live now. It is your way back.
- [ ] Make a verified recovery point in an approved private place ([BACKUP_STRATEGY](BACKUP_STRATEGY.md)).

## 1. Migration

It replaces three functions and adds one. It changes no table and no row, and takes under a second.

```bash
npx supabase migration list --workdir backend --linked   # only 20261225100000 may be missing on the remote side
npx supabase db push --workdir backend --linked
```

- [ ] In the SQL editor, this must return `true`:

```sql
select pg_get_functiondef('public.fail_stuck_submissions'::regproc) like '%attempts = 0%'
   and pg_get_functiondef('public.media_retention_candidates'::regproc) like '%attempts = 0%'
   and to_regprocedure('public.review_overdue(public.promotion_review_status, timestamptz, timestamptz, integer, integer[])') is not null;
```

## 2. Merge the release branch

One commit on `release/saleem-round-3`, checked by CI and a Vercel preview, then squash-merged so that `master` gets one new
commit:

```bash
gh pr merge release/saleem-round-3 --squash      # keep the branch
```

- [ ] GitHub Actions is green, and the Vercel log ends with `PRERENDER COMPLETE: 16/16 pages`.
- [ ] `node scripts/smoke-production.mjs https://saleem-app.vercel.app --commit=$(git rev-parse HEAD) --demo`

## 3. Look at it

- [ ] Enter the individual demo, wait 20 minutes, reload: the samples say "not checked yet", not "failed".
- [ ] Enter the same company role in two browsers. Sign out of one; the other must keep working after a reload.
- [ ] As a company owner, the overdue number on the home page equals the queue's.
- [ ] `/sample`: the video plays after pressing play.
- [ ] On a real phone: sign-in page in Arabic and English.
- [ ] Supabase → Authentication → Emails → Magic link: does the text contain `{{ .Token }}`? If not, partners only get a link.

## If something is wrong

| Problem | Way back |
|---|---|
| The site | Vercel → Deployments → the previous one → Promote. It works with the new functions. |
| The migration | Run `backend/supabase/rollbacks/20261225100000_never_started_and_overdue.down.sql` in the SQL editor. The old job then fails every check saved and never started for more than ten minutes, as it does today. |

Before an event, also follow [DEMO_EVENT_READINESS](DEMO_EVENT_READINESS.md).
