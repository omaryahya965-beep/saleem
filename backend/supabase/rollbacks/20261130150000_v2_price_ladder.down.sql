-- Rollback of 20261130150000_v2_price_ladder (ENTRY). Prices, allowances and taglines go back to the C4 values
-- (20261129110000_v2_subscriptions). Features and seats were not changed by the ladder and are left alone.
-- Subscriptions and simulated invoices are data and stay as they are.
begin;
update public.plans set price_monthly_sar = 89, price_yearly_sar = 890, monthly_checks = 60,
  limits = '{"analysis":60,"ask":200,"script":30,"correction":30,"voice":30,"image":0,"video":0,"rule_draft":0,"rule_test":0}'::jsonb,
  tagline_ar = 'لصنّاع المحتوى الذين ينشرون إعلانات بانتظام', tagline_en = 'For creators who publish ads regularly'
where id = 'creator';
update public.plans set price_monthly_sar = 229, price_yearly_sar = 2290, monthly_checks = 200,
  limits = '{"analysis":200,"ask":600,"script":100,"correction":100,"voice":100,"image":0,"video":0,"rule_draft":0,"rule_test":0}'::jsonb,
  tagline_ar = 'للمحترفين والمستقلين بحجم عمل أكبر', tagline_en = 'For professionals and freelancers with a larger workload'
where id = 'creator_pro';
update public.plans set price_monthly_sar = 1190, price_yearly_sar = 11900,
  tagline_ar = 'لفرق التسويق الصغيرة: مراجعة واعتماد وقواعد الشركة', tagline_en = 'For small marketing teams: review, approval and company rules'
where id = 'team';
update public.plans set price_monthly_sar = 3490, price_yearly_sar = 34900, monthly_checks = 1500,
  limits = '{"analysis":1500,"ask":2000,"script":400,"correction":400,"voice":400,"image":0,"video":0,"rule_draft":100,"rule_test":400}'::jsonb,
  tagline_ar = 'للشركات والوكالات: شركاء بلا حد وواجهة برمجية وتحليلات', tagline_en = 'For companies and agencies: unlimited partners, API and analytics'
where id = 'business';
update public.plans set tagline_ar = 'للجهات الكبيرة: حزم قواعد مخصصة واتفاقية مستوى خدمة',
  tagline_en = 'For large organisations: dedicated rule packs and an SLA' where id = 'enterprise';
update public.plans set tagline_ar = 'لتجربة فحص إعلاناتك قبل النشر', tagline_en = 'Try checking your ads before you publish'
where id = 'free';
update public.plans a set limits = b.limits, price_monthly_sar = b.price_monthly_sar,
  price_yearly_sar = b.price_yearly_sar, monthly_checks = b.monthly_checks
from public.plans b where a.id = 'agency' and b.id = 'business';
commit;
