-- Owner redesign §7 (ENTRY, 20261130150000_v2_price_ladder): the price ladder. Creator is 59 SAR a month; yearly is
-- 10 × monthly on every paid plan; individual and business families each climb in price AND allowance; seats and
-- features are unchanged; the simulated checkout charges the new prices with 15% VAT; Free and Team allowances are
-- unchanged; the legacy agency plan mirrors Business; enterprise stays by contract.
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

insert into auth.users (id, email) values
  ('25000000-0000-0000-0000-000000000001', 'solo@ladder.test'), ('25000000-0000-0000-0000-000000000002', 'owner@ladder.test');
update public.profiles set plan_id = 'free' where id::text like '25000000-%';

create or replace function pg_temp.as_user(_u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', _u, true), set_config('request.jwt.claim.role', 'authenticated', true)
$$;

-- Catalogue as anon (what /pricing reads).
set local role anon;
do $$ declare r record; prev_price numeric; prev_checks int; fam text; begin
  if (select string_agg(id || '=' || coalesce(price_monthly_sar::text, '-'), ',' order by sort) from public.plan_catalog())
     <> 'free=0,creator=59,creator_pro=149,team=799,business=2490,enterprise=-' then
    raise exception 'ladder: %', (select string_agg(id || '=' || coalesce(price_monthly_sar::text, '-'), ',' order by sort) from public.plan_catalog());
  end if;
  -- Yearly = 10 × monthly everywhere (consistent two-months-free discount).
  if exists (select 1 from public.plan_catalog() where not contact_sales and price_yearly_sar <> price_monthly_sar * 10) then
    raise exception 'yearly is not 10 x monthly';
  end if;
  -- Within each family, price and checks strictly climb (enterprise: by contract, no cap).
  for fam in select unnest(array['individual', 'business']) loop
    prev_price := -1; prev_checks := -1;
    for r in select * from public.plan_catalog() where audience = fam and not contact_sales order by sort loop
      if r.price_monthly_sar <= prev_price or (r.limits->>'analysis')::int <= prev_checks then
        raise exception 'family % does not climb at %', fam, r.id;
      end if;
      prev_price := r.price_monthly_sar; prev_checks := (r.limits->>'analysis')::int;
    end loop;
  end loop;
  -- Allowances (the server's ai_reserve limits).
  if (select limits from public.plan_catalog() where id = 'creator') @> '{"analysis":40,"ask":100,"script":20,"correction":20}' is not true
     or (select limits from public.plan_catalog() where id = 'creator_pro') @> '{"analysis":120,"ask":300,"script":60,"correction":60}' is not true
     or (select limits from public.plan_catalog() where id = 'business') @> '{"analysis":1000,"ask":1500,"script":300,"correction":300,"rule_draft":100,"rule_test":300}' is not true
     or (select limits from public.plan_catalog() where id = 'team') @> '{"analysis":300,"ask":500,"script":100,"correction":100,"rule_draft":30,"rule_test":100}' is not true
     or (select limits from public.plan_catalog() where id = 'free') @> '{"analysis":5,"ask":20,"script":3,"correction":3}' is not true then
    raise exception 'allowances';
  end if;
  if (select monthly_checks from public.plan_catalog() where id = 'creator') <> 40 then raise exception 'monthly_checks mirror'; end if;
  -- Seats and enforced features unchanged.
  if (select seats from public.plan_catalog() where id = 'team') <> 5 or (select seats from public.plan_catalog() where id = 'business') <> 20
     or (select seats from public.plan_catalog() where id = 'enterprise') is not null then raise exception 'seats'; end if;
  if (select features->>'api' from public.plan_catalog() where id = 'business') <> 'true'
     or (select features->>'api' from public.plan_catalog() where id = 'team') <> 'false'
     or (select features->>'priority' from public.plan_catalog() where id = 'creator_pro') <> 'false'
     or (select features->>'fix' from public.plan_catalog() where id = 'free') <> 'limited' then raise exception 'features changed'; end if;
  if not (select contact_sales from public.plan_catalog() where id = 'enterprise')
     or (select price_monthly_sar from public.plan_catalog() where id = 'enterprise') is not null then raise exception 'enterprise'; end if;
  if (select tagline_en from public.plan_catalog() where id = 'creator') is null then raise exception 'tagline'; end if;
end $$;
reset role;
do $$ begin
  if (select row(price_monthly_sar, price_yearly_sar, limits, monthly_checks) from public.plans where id = 'agency')
     is distinct from (select row(price_monthly_sar, price_yearly_sar, limits, monthly_checks) from public.plans where id = 'business') then
    raise exception 'agency mirrors business';
  end if;
end $$;

-- Simulated checkout charges the ladder's prices (VAT 15%).
set local role authenticated;
select pg_temp.as_user('25000000-0000-0000-0000-000000000001');
do $$ declare r jsonb; begin
  r := public.simulate_checkout('creator', 'month');
  if (r->'invoice'->>'amount_sar')::numeric <> 59 or (r->'invoice'->>'vat_sar')::numeric <> 8.85
     or (r->'invoice'->>'total_sar')::numeric <> 67.85 then raise exception 'creator checkout: %', r; end if;
  if (public.my_subscription()->'usage'->'analysis'->>'limit')::int <> 40 then raise exception 'creator allowance'; end if;
  r := public.simulate_checkout('creator_pro', 'year');
  if r->'invoice'->>'kind' <> 'upgrade' or (r->'invoice'->>'amount_sar')::numeric <> 1490
     or (r->'invoice'->>'total_sar')::numeric <> 1713.5 then raise exception 'pro yearly upgrade: %', r; end if;
end $$;
select pg_temp.as_user('25000000-0000-0000-0000-000000000002');
select set_config('test.org', public.create_organization('Ladder Co')::text, true);
do $$ declare r jsonb; o uuid := current_setting('test.org')::uuid; begin
  r := public.simulate_checkout('team', 'month', o);
  if (r->'invoice'->>'amount_sar')::numeric <> 799 or (r->'invoice'->>'vat_sar')::numeric <> 119.85
     or (r->'invoice'->>'total_sar')::numeric <> 918.85 then raise exception 'team checkout: %', r; end if;
  r := public.simulate_checkout('business', 'month', o);
  if (r->'invoice'->>'amount_sar')::numeric <> 2490 or (r->'invoice'->>'total_sar')::numeric <> 2863.5 then
    raise exception 'business upgrade: %', r; end if;
end $$;
reset role;

select pass('price ladder: creator 59, yearly 10x, families climb, allowances, seats/features unchanged, checkout prices');
select * from finish();
rollback;
