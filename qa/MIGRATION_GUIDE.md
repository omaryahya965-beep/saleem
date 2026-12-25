# Migration guide

**Pushing to GitHub does not run migrations.** It only deploys the frontend.

One migration is waiting: `20261225100000_never_started_and_overdue.sql`. Commands, the check afterwards and the way back are in
step 1 of the [DEPLOYMENT_CHECKLIST](DEPLOYMENT_CHECKLIST.md).

If `migration list` shows any other migration missing on the remote side, **stop**: `db push` would apply that one too.

`20261224100000_perf_promotions_read_policy.sql` was applied to production with the release of 24 December.
