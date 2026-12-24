# Migration guide

**Pushing to GitHub does not run migrations.** It only deploys the frontend. You run the migration yourself.

There is one: `backend/supabase/migrations/20261224100000_perf_promotions_read_policy.sql`. It replaces one read policy
and adds one function. It changes no data and takes well under a second.

**Order:** it does not matter. The new frontend works without the migration, and the old frontend works with it. Push
the frontend first, check the site, then migrate, so that a problem has only one possible cause.

## Steps

1. Take a backup in the Supabase dashboard (Database → Backups), or confirm that today's exists.
2. See what is pending:

   ```bash
   npx supabase migration list --workdir backend --linked
   ```

   Only `20261224100000` should be missing on the remote side. **If others are missing, stop**: the next command would
   apply them too.
3. Apply it:

   ```bash
   npx supabase db push --workdir backend --linked
   ```

4. Check in the SQL editor that the new policy is there. The result must mention `my_org_ids`:

   ```sql
   select pg_get_expr(polqual, polrelid) from pg_policy
   where polname = 'promotions_select' and polrelid = 'public.promotions'::regclass;
   ```

5. Sign in as a demo owner and a demo reviewer: both see the same advertisements as before.

## Undo

Run `backend/supabase/rollbacks/20261224100000_perf_promotions_read_policy.down.sql` in the SQL editor. It restores the
old policy and removes the migration's entry. Tested locally in both directions.

## Not needed

New secrets, new environment variables, changes to storage. The `demo-login` function is a separate, optional step
([DEPLOYMENT_CHECKLIST](DEPLOYMENT_CHECKLIST.md)).
