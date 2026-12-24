# Deployment checklist

Three independent steps, in this order. Only the first is required; the site works after each one.

| Step | Required | What it brings |
|---|---|---|
| 1 Push the code | yes | everything except the two rows below |
| 2 Run the migration | optional, recommended | faster lists for organisations with thousands of advertisements |
| 3 Redeploy `demo-login` | optional, recommended | company demo roles reach their dashboard about 350 ms earlier |

## 0. Before the push

- [ ] Read `git diff`, [REMAINING_ISSUES](REMAINING_ISSUES.md) and [MASTER_REPORT](MASTER_REPORT.md).
- [ ] Optional: run the checks yourself: `npm ci`, `npm run lint`, `npm run build`. The build must end with
      `PRERENDER COMPLETE: 16/16 pages`.
- [ ] In Vercel, note which deployment is live now. It is your way back.

## 1. Push the code

New files must be included, or the build fails. `git add -A` takes them all; nothing generated is among them.

```bash
git add -A
git status            # expect only source, tests, scripts, docs and qa/
git commit -m "perf: second optimisation round, QA fixes and reports"
git push origin master
```

To see it on a preview first, push a branch instead: `git push origin HEAD:perf-round-2`. The preview talks to the
production database unless you configured it otherwise.

- [ ] GitHub Actions is green.
- [ ] The Vercel build log ends with `PRERENDER COMPLETE: 16/16 pages`. A box with `PRERENDER PARTIAL` or
      `PRERENDER FAILED` names the reason; the site then works, but public pages show their content later.
- [ ] Run the smoke suite. All checks must pass:

```bash
node scripts/smoke-production.mjs https://saleem-app.vercel.app --commit=$(git rev-parse HEAD)
```

- [ ] Open the site on a real phone, once in Arabic and once in English, and sign in with two demo roles.
- [ ] Once this has worked, you may set `PRERENDER_STRICT=1` in Vercel, so that a failed prerender stops a deployment.

## 2. Run the migration

Follow [MIGRATION_GUIDE](MIGRATION_GUIDE.md), then run the smoke suite again. A push never runs a migration.

## 3. Redeploy `demo-login`

```bash
npx supabase functions deploy demo-login --workdir backend --project-ref <your project ref>
node scripts/smoke-production.mjs https://saleem-app.vercel.app --demo
```

The first sign-in to each company role after this writes the note about its workspace; the gain starts with the second.

Before an event, also follow [DEMO_EVENT_READINESS](DEMO_EVENT_READINESS.md).

## If something is wrong

| Problem | Way back |
|---|---|
| The site | Vercel → Deployments → the previous one → Promote. It works with or without steps 2 and 3. |
| The migration | Run `backend/supabase/rollbacks/20261224100000_perf_promotions_read_policy.down.sql` in the SQL editor. |
| `demo-login` | Check out the previous commit's version of the function and deploy it the same way. |
