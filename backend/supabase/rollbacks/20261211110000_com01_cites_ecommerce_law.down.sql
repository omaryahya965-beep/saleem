-- Rollback of 20261211110000_com01_cites_ecommerce_law.sql: COM-01 back to the guide source, and the function as before.
create or replace function public.c3_fix_rule_metadata()
returns void language sql security definer set search_path = '' as $f$
  -- Mawthooq rules: the official service page instead of a non-authority site.
  update public.rules set source_url = 'https://gmedia.gov.sa/ar/services/licensing-for-providing-advertising-content-through-social-media-platforms-trusted'
  where code in ('MAW-01', 'MAW-02', 'MAW-03', 'MAW-04') and source_url ~* 'mawthooq\.sa';
  -- GCAM is now GMedia (gcam.gov.sa no longer resolves); a homepage citation, labelled as such by citation_scope.
  update public.rules set source_url = 'https://gmedia.gov.sa/ar', source_name = 'ضوابط المحتوى – الهيئة العامة لتنظيم الإعلام'
  where code in ('CNT-01', 'CNT-02', 'CNT-03', 'CNT-04', 'CNT-05', 'CNT-06') and source_url ~* 'gcam\.gov\.sa';
  -- COM-01 (applied, illustrative): the verbatim article quoted in the Ministry of Commerce's official guide.
  update public.rules set
    official_text_ar = $q$تنص المادة (الحادية عشرة) من نظام التجارة الإلكترونية على أن يحظر تضمين الإعلان الإلكتروني ما يأتي: أ/ عرضاً أو بياناً أو ادعاءً كاذباً أو مصوغاً بعبارات من شأنها أن تؤدي بصورة مباشرة أو غير مباشرة إلى خداع المستهلك أو تضليله.$q$,
    article_ref = $q$نظام التجارة الإلكترونية، المادة (11) الفقرة (أ)$q$,
    applicability_ar = coalesce(nullif(applicability_ar, ''), $q$كل إعلان إلكتروني يقوم به موفر الخدمة بهدف تشجيع بيع منتج أو تقديم خدمة بأسلوب مباشر أو غير مباشر (تعريف «الإعلان الإلكتروني» في النظام).$q$),
    regulatory_source_id = 'sa:ECG', source_url = 'https://mc.gov.sa/DOC/ECV.pdf'
  where code = 'COM-01' and official_text_ar is null
    and exists (select 1 from public.regulatory_sources where id = 'sa:ECG');
$f$;
revoke all on function public.c3_fix_rule_metadata() from public, anon, authenticated;

update public.rules r
set regulatory_source_id = 'sa:ECG',
    change_reason = $q$Rollback D255: أُعيد ربط القاعدة بدليل وزارة التجارة.$q$
from public.rulebook_versions v
where v.id = r.rulebook_version_id and v.is_active and r.code = 'COM-01' and r.regulatory_source_id = 'sa:EC';
