-- PERF: read promotions without calling a function per row.
--
-- The policy was `using (can_read_promotion(id))`: a SECURITY DEFINER function PostgreSQL cannot inline, run for every
-- candidate row before ORDER BY / LIMIT, and each call looks the same row up again and then its membership. Measured on
-- an organisation with 5,000 advertisements: about 310 ms for the dashboard, the ads list and the queue badge each.
-- The same predicate with the caller's organisations read ONCE per query: 3-5 ms.
--
-- The rule itself is unchanged, term by term (can_read_promotion, 20261119100000 and later): a demo sample, the owner,
-- an internal reader role of the organisation, or the legal reviewer of an escalated / decided case. can_read_promotion
-- stays: other policies and functions use it. Checked in tests/p27_promotions_read_policy.test.sql.
-- No data changes. Rollback: rollbacks/20261224100000_perf_promotions_read_policy.down.sql

-- The caller's OWN organisations where they hold one of the given roles (never another user's).
create or replace function public.my_org_ids(_roles public.org_role[])
returns uuid[]
language sql stable security definer set search_path to ''
as $$
  select coalesce(array_agg(org_id), '{}')
  from public.org_members
  where user_id = auth.uid() and role = any (_roles)
$$;
comment on function public.my_org_ids(public.org_role[]) is
  'Organisations where the caller holds one of the roles; used by RLS as a once-per-query sub-select (PERF).';
revoke all on function public.my_org_ids(public.org_role[]) from public, anon;
grant execute on function public.my_org_ids(public.org_role[]) to authenticated, service_role;

drop policy if exists promotions_select on public.promotions;
create policy promotions_select on public.promotions for select to authenticated using (
  is_demo
  or owner_id = (select auth.uid())
  or org_id = any ((select public.my_org_ids(
       array['owner', 'admin', 'reviewer', 'compliance_lead', 'viewer']::public.org_role[]))::uuid[])
  or (org_id = any ((select public.my_org_ids(array['legal']::public.org_role[]))::uuid[])
      and public.legal_case(id))
);
