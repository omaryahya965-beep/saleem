-- Rollback of 20261224100000_perf_promotions_read_policy.sql (no data involved).
drop policy if exists promotions_select on public.promotions;
create policy promotions_select on public.promotions for select to authenticated
  using (public.can_read_promotion(id));
drop function if exists public.my_org_ids(public.org_role[]);
delete from supabase_migrations.schema_migrations where version = '20261224100000';
