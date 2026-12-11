-- D255 (owner, 2026-12-11): COM-01 findings were still shown as تنبيه after D254. Cause: COM-01 cited the Ministry of
-- Commerce GUIDE (regulatory source 'sa:ECG', status 'guideline'), and evaluate.ts caps every finding of a guideline-
-- sourced rule at warning (D93). But the text COM-01 enforces is the LAW itself: E-Commerce Law, Art. 11(a) (its
-- official_text_ar and article_ref already say so; the guide only quotes the article). The binding source is 'sa:EC'
-- (نظام التجارة الإلكترونية, laws.boe.gov.sa). This relinks COM-01 to it. Nothing else changes: source_url stays the
-- guide where the article text was read (page 3), review_state / legal_status / verification data are untouched, and
-- 'sa:EC' keeps its own status (it is not marked in force here). AI-01 stays on the SDAIA guideline (D93).
-- 1. Fresh installs: seed.sql calls c3_fix_rule_metadata(), so it links COM-01 to the law from now on.
-- 2. Existing databases: the published rulebook's COM-01 row is relinked. Idempotent.
-- Rollback: rollbacks/20261211110000_com01_cites_ecommerce_law.down.sql.
create or replace function public.c3_fix_rule_metadata()
returns void language sql security definer set search_path = '' as $f$
  -- Mawthooq rules: the official service page instead of a non-authority site.
  update public.rules set source_url = 'https://gmedia.gov.sa/ar/services/licensing-for-providing-advertising-content-through-social-media-platforms-trusted'
  where code in ('MAW-01', 'MAW-02', 'MAW-03', 'MAW-04') and source_url ~* 'mawthooq\.sa';
  -- GCAM is now GMedia (gcam.gov.sa no longer resolves); a homepage citation, labelled as such by citation_scope.
  update public.rules set source_url = 'https://gmedia.gov.sa/ar', source_name = 'ضوابط المحتوى – الهيئة العامة لتنظيم الإعلام'
  where code in ('CNT-01', 'CNT-02', 'CNT-03', 'CNT-04', 'CNT-05', 'CNT-06') and source_url ~* 'gcam\.gov\.sa';
  -- COM-01 (applied, illustrative): E-Commerce Law Art. 11(a), verbatim as quoted in the Ministry of Commerce's guide (D255: the law is the source).
  update public.rules set
    official_text_ar = $q$تنص المادة (الحادية عشرة) من نظام التجارة الإلكترونية على أن يحظر تضمين الإعلان الإلكتروني ما يأتي: أ/ عرضاً أو بياناً أو ادعاءً كاذباً أو مصوغاً بعبارات من شأنها أن تؤدي بصورة مباشرة أو غير مباشرة إلى خداع المستهلك أو تضليله.$q$,
    article_ref = $q$نظام التجارة الإلكترونية، المادة (11) الفقرة (أ)$q$,
    applicability_ar = coalesce(nullif(applicability_ar, ''), $q$كل إعلان إلكتروني يقوم به موفر الخدمة بهدف تشجيع بيع منتج أو تقديم خدمة بأسلوب مباشر أو غير مباشر (تعريف «الإعلان الإلكتروني» في النظام).$q$),
    regulatory_source_id = 'sa:EC', source_url = 'https://mc.gov.sa/DOC/ECV.pdf'
  where code = 'COM-01' and official_text_ar is null
    and exists (select 1 from public.regulatory_sources where id = 'sa:EC');
$f$;
revoke all on function public.c3_fix_rule_metadata() from public, anon, authenticated;

update public.rules r
set regulatory_source_id = 'sa:EC',
    change_reason = $q$D255 (2026-12-11): مصدر القاعدة هو نظام التجارة الإلكترونية نفسه (المادة 11/أ) لا دليل الوزارة الذي ينقل نصها؛ لذا لا تُحدّ نتائجها بتنبيه. النص والحالة دون تغيير.$q$
from public.rulebook_versions v
where v.id = r.rulebook_version_id
  and v.is_active
  and r.code = 'COM-01'
  and r.regulatory_source_id = 'sa:ECG'
  and exists (select 1 from public.regulatory_sources where id = 'sa:EC');
