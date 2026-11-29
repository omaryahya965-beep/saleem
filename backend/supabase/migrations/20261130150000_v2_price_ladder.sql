-- Owner redesign override §7 (ENTRY stream): the price ladder. The creator / individual paid entry plan becomes
-- 59 SAR a month (was 89) and the rest of the ladder is rebalanced around it. Data only: no table, function or
-- trigger changes. Rollback: rollbacks/20261130150000_v2_price_ladder.down.sql. Test: p25_price_ladder.
--
-- Rules kept from C4 (D231) and the seat/entitlement audit (20261130110000):
--   * prices are SAR excluding 15% VAT; yearly = 10 × monthly (two months free) on every paid plan;
--   * features (what each plan unlocks) are unchanged: only prices, allowances and taglines move;
--   * seats are unchanged (Team 5, Business 20, Enterprise by contract), so no organisation crosses a seat limit;
--   * the Free plan and the Team allowances are unchanged (existing pgTAP limits for free / team stay true);
--   * every price goes DOWN or stays: no existing (simulated) subscriber pays more at renewal;
--   * billing_events (simulated invoices) are immutable and are not touched: historical invoices keep their amounts.
--
-- Ladder (rationale and AI-cost check in SALEEM_BUSINESS_MODEL.md §2 and §4; proposed prices, not validated with
-- customers):
--   individual  free        0      5 checks · Ask 20  · Fix 3   · Studio 3
--               creator     59     40 checks · Ask 100 · Fix 20  · Studio 20
--               creator_pro 149    120 checks · Ask 300 · Fix 60 · Studio 60
--   business    team        799    5 seats · 300 checks · Ask 500 · Fix 100 · Studio 100 · 30 policy drafts · 100 tests
--               business    2,490  20 seats · 1,000 checks · Ask 1,500 · Fix 300 · Studio 300 · 100 drafts · 300 tests
--               enterprise  by contract
-- `voice` mirrors `script` (nothing consumes it; kept so old clients read a number). image / video stay 0.

update public.plans set
  price_monthly_sar = 59, price_yearly_sar = 590, monthly_checks = 40,
  limits = '{"analysis":40,"ask":100,"script":20,"correction":20,"voice":20,"image":0,"video":0,"rule_draft":0,"rule_test":0}'::jsonb,
  tagline_ar = 'لصانع المحتوى الذي ينشر إعلانات كل أسبوع',
  tagline_en = 'For creators who publish sponsored posts every week'
where id = 'creator';

update public.plans set
  price_monthly_sar = 149, price_yearly_sar = 1490, monthly_checks = 120,
  limits = '{"analysis":120,"ask":300,"script":60,"correction":60,"voice":60,"image":0,"video":0,"rule_draft":0,"rule_test":0}'::jsonb,
  tagline_ar = 'للمستقلين والمسوّقين الذين يفحصون إعلانات كثيرة',
  tagline_en = 'For freelancers and marketers who check many ads'
where id = 'creator_pro';

update public.plans set
  price_monthly_sar = 799, price_yearly_sar = 7990,
  tagline_ar = 'لفرق التسويق الصغيرة والوكالات: مراجعة واعتماد وسياسات الشركة',
  tagline_en = 'For small marketing teams and agencies: review, approval and company policies'
where id = 'team';

update public.plans set
  price_monthly_sar = 2490, price_yearly_sar = 24900, monthly_checks = 1000,
  limits = '{"analysis":1000,"ask":1500,"script":300,"correction":300,"voice":300,"image":0,"video":0,"rule_draft":100,"rule_test":300}'::jsonb,
  tagline_ar = 'للشركات متعددة الفرق: شركاء بلا حد، وواجهة برمجية، وتحليلات',
  tagline_en = 'For companies with several teams: unlimited partners, API and analytics'
where id = 'business';

update public.plans set
  tagline_ar = 'للجهات الكبيرة والمنظَّمة: حدود وقواعد مخصّصة بعقد',
  tagline_en = 'For large and regulated organisations: custom limits and rules by contract'
where id = 'enterprise';

update public.plans set
  tagline_ar = 'لتجربة سَليم على إعلاناتك الأولى',
  tagline_en = 'Try SALEEM on your first ads'
where id = 'free';

-- Legacy `agency` (v1, not public) keeps mirroring Business, as C4 set it up.
update public.plans a set limits = b.limits, price_monthly_sar = b.price_monthly_sar,
  price_yearly_sar = b.price_yearly_sar, monthly_checks = b.monthly_checks
from public.plans b where a.id = 'agency' and b.id = 'business';
