-- Transformation C3 (D229–): one canonical rule lifecycle. Adds the `advisory` state (technically evaluable, NOT
-- legally reviewed: findings are capped at warning and labelled), the SQL mirror of the effective-status table
-- (rule_effective_status, same as _shared/rules/status.ts and frontend/src/lib/rules/status.ts), the public
-- rulebook_coverage(), honest source metadata, and the advisory selection by explicit criteria.
--
-- Nothing here makes a rule `active` and nothing claims a legal review. The official Arabic texts below were copied
-- verbatim from government sources on 2026-11-23 for the reverted activation batch (commits c63b99d → 3b67590); they
-- are reused as provenance only, without the reviewer of record that batch had set.
-- Rollback: rollbacks/20261129130000_v2_rule_lifecycle.down.sql (schema + data).

-- ---- 1. Lifecycle state and the canonical effective status ------------------------------------------------------
alter table public.rules drop constraint if exists rules_review_state_check;
alter table public.rules add constraint rules_review_state_check
  check (review_state in ('draft', 'legal_review', 'advisory', 'active', 'archived'));

-- C3 table: inactive | archived | draft | legal_review | advisory | system | applied_illustrative | applied.
-- Evaluated by the engine: system, applied_illustrative, applied (normal findings) and advisory (capped, labelled).
create or replace function public.rule_effective_status(_review_state text, _is_active boolean, _legal_status text, _pack text)
returns text language sql immutable set search_path = '' as $$
  select case
    when not coalesce(_is_active, false) then 'inactive'
    when _review_state = 'archived' then 'archived'
    when _review_state = 'draft' then 'draft'
    when _review_state = 'legal_review' then 'legal_review'
    when _review_state = 'advisory' then 'advisory'
    when _review_state = 'active' and _pack in ('sa-system', 'saleem-system') then 'system'
    when _review_state = 'active' and _legal_status = 'legally_reviewed' then 'applied'
    when _review_state = 'active' then 'applied_illustrative'
    else 'draft' end
$$;
grant execute on function public.rule_effective_status(text, boolean, text, text) to anon, authenticated, service_role;

-- How precise a rule's citation is, derived from its data (never typed by hand): an article reference, a document,
-- or only an authority's homepage. Homepage-only citations stay, labelled as such.
alter table public.rules add column if not exists citation_scope text generated always as (
  case when nullif(trim(article_ref), '') is not null then 'article'
       when source_url ~* '^https?://[^/]+/?((ar|en)/?)?$' then 'homepage'
       else 'document' end) stored;

-- The platform admin's state tool accepts advisory (it needs the official text; it is never a legal approval).
create or replace function public.set_rule_review_state(_rule uuid, _state text, _reason text, _official_text_ar text default null, _reviewer text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare _r public.rules;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'code:forbidden' using errcode = '42501'; end if;
  if _state not in ('draft', 'legal_review', 'advisory', 'active', 'archived') then raise exception 'code:invalid_state' using errcode = 'P0001'; end if;
  if coalesce(trim(_reason), '') = '' then raise exception 'code:reason_required' using errcode = 'P0001'; end if;
  select * into _r from public.rules where id = _rule for update;
  if _r.id is null then raise exception 'code:not_found' using errcode = 'P0001'; end if;
  if _state = 'active' and (coalesce(trim(coalesce(_official_text_ar, _r.official_text_ar)), '') = '' or coalesce(trim(_reviewer), '') = '') then
    raise exception 'code:activation_requires_review' using errcode = 'P0001';
  end if;
  if _state = 'advisory' and coalesce(trim(coalesce(_official_text_ar, _r.official_text_ar)), '') = '' then
    raise exception 'code:advisory_requires_official_text' using errcode = 'P0001';
  end if;
  update public.rules set
    review_state = _state,
    change_reason = _reason,
    official_text_ar = coalesce(nullif(trim(_official_text_ar), ''), official_text_ar),
    legal_reviewed_by = case when _state = 'active' then trim(_reviewer) else legal_reviewed_by end,
    legal_reviewed_at = case when _state = 'active' then now() else legal_reviewed_at end
  where id = _rule;
end $$;

-- ---- 2. Source metadata ------------------------------------------------------------------------------------------
-- A source is `in_force` only when its official text was opened; otherwise its status is unknown (audit §9.5:
-- mc-ecommerce-law and gmedia-mawthooq were in_force while unconfirmed).
update public.regulatory_sources set status = 'unknown',
  notes = concat_ws(' ', notes, $q$C3 (2026-11-29): الحالة «غير معروفة» إلى أن يُفتح النص الرسمي ويُتحقق من سريانه.$q$)
where status = 'in_force' and verification <> 'official_text_opened';
-- www.mawthooq.sa is not the authority's site; the official Mawthooq service page is on gmedia.gov.sa.
update public.regulatory_sources set url = 'https://gmedia.gov.sa/ar/services/licensing-for-providing-advertising-content-through-social-media-platforms-trusted',
  notes = concat_ws(' ', notes, $q$C3 (2026-11-29): الرابط السابق www.mawthooq.sa ليس موقع الهيئة؛ استُبدل بصفحة خدمة «موثوق» الرسمية. لم يُنسخ نص الشروط.$q$)
where id = 'gmedia-mawthooq' and url ~* 'mawthooq\.sa';
-- The Arabic texts reused below were opened on these official pages on 2026-11-23 (text copy, not a legal review).
update public.regulatory_sources set verification = 'official_text_opened', verified_at = '2026-11-23',
  verified_by = $q$فريق سَليم التقني — نسخ النص فقط، ليست مراجعة قانونية$q$,
  notes = concat_ws(' ', notes, $q$C3: النص العربي للائحة مؤسسات السوق المالية (PDF الهيئة) فُتح في 2026-11-23. حالة السريان لم تُؤكَّد بمراجعة قانونية.$q$)
where id = 'sa:CMA' and verification = 'official_status_unconfirmed';
update public.regulatory_sources set url = 'https://rulebook.sama.gov.sa/ar/node/1715',
  notes = concat_ws(' ', notes, $q$C3: النص العربي في دليل أنظمة البنك المركزي (تعميم 44064343، 1444/08/13هـ).$q$)
where id = 'sama-adv-rules-2023' and url = 'https://rulebook.sama.gov.sa/en/node/1715';

-- ---- 3. Official texts (provenance) for draft rules, from the reverted batch; review_state is not touched here --
update public.rules set
  official_text_ar = $q$ب) قبل إرسال إعلان الأوراق المالية المعدّ مسبقاً، أو اعتماد محتواه لإرساله من قبل شخص آخر، يجب على مؤسسة السوق المالية التأكد من الآتي: 1) استيفاء إعلان الأوراق المالية لمتطلبات هذا الباب بعد اعتماده من مسؤول معيّن لدى مؤسسة السوق المالية. … و) يجب على مؤسسة السوق المالية الاحتفاظ بسجل كامل بكل إعلان أوراق مالية معدّ مسبقاً اعتمدته وتأكدت من مطابقته للمتطلبات.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 33(ب)(1) و33(و)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات الأوراق المالية المعدّة مسبقاً التي تصدرها مؤسسة السوق المالية أو تعتمد محتواها (إجراء داخلي يُتحقق منه بسجل الاعتماد).$q$),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$CMA-CMI-33-APPROVAL$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$ب) قبل إرسال إعلان الأوراق المالية المعدّ مسبقاً، أو اعتماد محتواه لإرساله من قبل شخص آخر، يجب على مؤسسة السوق المالية التأكد من الآتي: … 2) أن الإعلان واضح وعادل وغير مضلل.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 33(ب)(2)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$كل إعلان أوراق مالية معدّ مسبقاً تصدره مؤسسة السوق المالية أو تعتمده.$q$),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$CMA-CMI-33-FAIR$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$33(ب)(3): أن الإعلان المعتمد محتواه لإرساله من قبل شخص آخر يتضمن الإفصاح بشكل واضح وعادل وغير مضلل بأن ذلك الشخص تلقى أو سيتلقى منافع مقابل إرسال ذلك الإعلان. الملحق (5-1) البند 12 «منافع الشخص المعلن»: إذا كانت محتويات الإعلان معتمدة من قبل مؤسسة السوق المالية لإرسالها من قبل شخص آخر، يجب على مؤسسة السوق المالية تضمين الإعلان بياناً تفصح فيه بشكل واضح وعادل وغير مضلل بأن ذلك الشخص تلقى أو سيتلقى منافع مقابل إرسال ذلك الإعلان.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 33(ب)(3)؛ الملحق (5-1) البند 12$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات أوراق مالية تعتمدها مؤسسة السوق المالية ويرسلها شخص آخر، ومنهم صنّاع المحتوى والمؤثرون.$q$),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$CMA-CMI-33-BENEFIT$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$يجب على مؤسسة السوق المالية عدم إرسال إعلان أوراق مالية إلى عميل تجزئة يتعلق بصندوق استثمار غير مخصص لعملاء التجزئة أو بمشتقات الأوراق المالية، إلا إذا قررت أن الأوراق المالية ملائمة لذلك العميل.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 35$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات موجهة لعملاء التجزئة عن صناديق استثمار غير مخصصة لهم أو عن مشتقات الأوراق المالية.$q$),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$CMA-CMI-35-RETAIL$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$9) الأداء السابق: يشترط في المعلومات المتعلقة بالأداء السابق للأوراق المالية أو لمؤسسة السوق المالية التي يتضمنها الإعلان ما يلي: 1) أن تشكل عرضاً عادلاً للأداء السابق للأوراق المالية أو لمؤسسة السوق المالية. 2) أن لا يتم اختيارها للمبالغة في أداء الأوراق المالية أو مؤسسة السوق المالية. 3) أن تبيّن مصدر المعلومات. 4) أن تكون مبنية على معلومات يمكن التأكد منها. 5) أن تحذر من أن الأداء السابق ليس بالضرورة دليلاً على الأداء في المستقبل.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 9$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات الأوراق المالية التي تتضمن معلومات عن الأداء السابق للورقة المالية أو لمؤسسة السوق المالية.$q$),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$CMA-CMI-A51-PAST$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$13) تذبذب القيمة: في الحالات التي يمكن فيها أن تتذبذب أسعار أو قيمة الأوراق المالية، يجب أن يتضمن الإعلان إفادة تبين أن الأسعار أو القيمة أو الدخل يمكن أن ينخفض، وتحذيراً حيث يلزم من أن المستثمر يمكن أن يسترد مبلغاً أقل من المبلغ الذي استثمره. 17) الأوراق المالية بعملة أجنبية: إذا كانت الورقة المالية بعملة أجنبية، يجب تحذير المستثمر من أن التغير في أسعار العملات يمكن أن يؤدي إلى تأثير سلبي على قيمة أو سعر أو دخل الورقة المالية. 18) الأوراق المالية غير القابلة للتحويل الفوري إلى سيولة: يجب أن ينص أي إعلان لورقة مالية غير قابلة للتحويل الفوري إلى سيولة على أنه قد يصعب على المستثمر: 1) بيع الورقة المالية أو تحويلها إلى نقد. 2) الحصول على معلومات موثوق بها حول قيمة الورقة المالية، أو مدى المخاطر التي تكون معرضة لها. 19) أتعاب البيع والرسوم: 1) إذا كان الإعلان يتعلق بورقة مالية تُخصم رسومها ومصاريفها في تاريخ الاستثمار الأولي أو عند بيع الاستثمار، يجب تضمين تحذير من أن تلك الرسوم قد تنطبق. 2) إذا كان الإعلان يتعلق بورقة مالية تنطبق عليها رسوم مرتبطة بالأداء، يجب تضمين تحذير من أن تلك الرسوم قد تنطبق.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البنود 13 و17 و18 و19$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات معدّة مسبقاً عن أوراق مالية محددة، كلٌّ بحسب حالته: القيمة المتذبذبة، العملة الأجنبية، عدم السيولة، الرسوم.$q$),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$CMA-CMI-A51-RISK$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$د) إذا كان إعلان الأوراق المالية المعدّ مسبقاً يتعلق بأوراق مالية معينة، يجب في هذه الحالة أن يحتوي على معلومات كافية لتمكين أي شخص من إجراء تقويم مدروس للأوراق المالية أو لنشاط الأوراق المالية ذي العلاقة.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 33(د)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-004$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$هـ) إذا علمت مؤسسة السوق المالية أن إعلان الأوراق المالية المعدّ مسبقاً لا يستوفي المتطلبات المنصوص عليها في هذا الباب، أو عند تلقيها توجيهاً من الهيئة في هذا الشأن، يجب عليها سحب الإعلان بأسرع وقت ممكن.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 33(هـ)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-005$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$ب) قبل القيام باتصال مباشر يجب على مؤسسة السوق المالية التأكد من الآتي: 1) موافقة المتلقي على تسلم إعلان الأوراق المالية. 2) أو أن المتلقي لديه علاقة عميل قائمة مع مؤسسة السوق المالية، ويُتوقع بموجب هذه العلاقة أن يتلقى هذا النوع من إعلانات الأوراق المالية.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 34(ب)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-007$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$ج) يجب على مؤسسة السوق المالية التأكد من أن أي شخص يقوم باتصال مباشر نيابة عنها، بما في ذلك أي شخص مسجل أو أي موظف آخر: … 3) يوضح غرض إعلان الأوراق المالية في بداية الاتصال، ويعرّف بنفسه وبمؤسسة السوق المالية التي يمثلها.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 34(ج)(3)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-008$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$ج) يجب على مؤسسة السوق المالية التأكد من أن أي شخص يقوم باتصال مباشر نيابة عنها: … 4) ولا يقوم بالاتصال بأي شخص في غير أوقات العمل ما لم يكن الشخص قد وافق مسبقاً على ذلك الاتصال.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، المادة 34(ج)(4)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-009$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$1) وضوح الغرض: يجب إيضاح الغرض من الإعلان.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 1$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-011$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$2) وضوح الموضوع: يجب أن تكون طبيعة ونوع أعمال الأوراق المالية ونوع الأوراق المالية التي يُعلن عنها واضحة.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 2$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-012$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$3) البيانات أو الوعود أو التوقعات: يجب أن يكون أي بيان أو وعد أو توقع عادلاً وغير مضلل في شكله ومضمونه. وفي حالة كون أي وعد أو توقع مبنياً على افتراضات، يجب بيان تلك الافتراضات.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 3$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-013$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$3) … ولا يجوز أن يشتمل الإعلان على توقع سعر مستقبلي محتمل للأوراق المالية.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 3$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-014$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$4) عدم وجود بيانات خاطئة أو مضللة: لا يجوز أن يحتوي الإعلان على أي بيانات خاطئة، أو مضللة تتعلق بأعمال الأوراق المالية لمؤسسة السوق المالية، أو حجمها، أو مواردها، أو أي نوع من الأوراق المالية.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 4$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-015$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$5) الاسم والعنوان والوضع النظامي: يجب أن يحتوي الإعلان (أو أن يوضح الشخص الذي يقوم بالإعلان) اسم وعنوان مؤسسة السوق المالية، مع إيضاح حصول مؤسسة السوق المالية على ترخيص من الهيئة.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 5$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-016$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$6) الضمانات: يجب أن لا يصف الإعلان أي ورقة مالية على أنها مضمونة ما لم يكن هناك ترتيب مبرم مع طرف ثالث ملزم وواجب التنفيذ نظاماً يضمن الوفاء التام بمطالبة المستثمر بموجب الضمان. وفي هذه الحالة يجب أن يحتوي الإعلان على تفاصيل كافية عن الضامن والضمان لتمكين أي مستثمر من إجراء تقويم عادل لقيمة الضمان.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 6$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-017$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$7) المقارنات: يجب أن تكون الإعلانات التي تقارن بين أوراق مالية أو خدمات مختلفة: 1) مبنية على حقائق تأكدت منها مؤسسة السوق المالية أو افتراضات مذكورة في الإعلان. 2) معروضة بطريقة عادلة ومتوازنة. 3) لا تغفل أي شيء جوهري يتعلق بالمقارنة.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 7$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-018$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$8) المصلحة الجوهرية: يجب على مؤسسة السوق المالية تضمين الإعلان بياناً يوضح الأحوال التي تعلم فيها أنها هي أو أي من تابعيها: 1) تملك أو يمكن أن تملك مركزاً استثمارياً، أو حصة في الأوراق المالية المعنية، أو في أوراق مالية ذات علاقة. 2) أو تقدّم أو قدّمت خلال الاثني عشر شهراً السابقة مشورة مهمة أو خدمات أعمال أوراق مالية لمُصدر الأوراق المالية المعنية أو أوراق مالية ذات علاقة.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 8$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-019$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$10) الزكاة والضرائب: إذا كان الإعلان يحتوي على أي إشارة إلى تأثير الزكاة والضرائب، يجب: 1) أن يبيّن مقدار الزكاة ومعدل الضريبة المفترض وأي إعفاءات. 2) أن ينص على احتمال تغير المعدلات والإعفاءات مع الوقت.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 10$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-023$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$11) حقوق الإلغاء: يجب أن يتضمن أي إعلان عن أوراق مالية تنطبق عليها حقوق إلغاء تفصيلاً عن تلك الحقوق بما في ذلك الفترة التي يجوز خلالها ممارستها.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 11$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-024$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$14) الملاءمة: إذا كان الإعلان يحتوي أو يشير إلى توصية حول ورقة مالية أو خدمة أوراق مالية محددة، يجب أن يحذّر الإعلان من أن هذه الورقة المالية قد لا تكون ملائمة لجميع الأشخاص الذين يتلقون الإعلان، وأنه إذا كانت لديهم أي شكوك، فعليهم الرجوع إلى مستشارهم الاستثماري.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 14$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-026$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$15) الأوراق المالية حادة التذبذب: إذا كان الإعلان يتعلق بورقة مالية معززة بالاقتراض، أو ورقة مالية مشروطة الالتزام، يجب أن ينص فيه بحسب الحالة على الآتي: 1) أن قيمة الورقة المالية يمكن أن تتعرض لانخفاض مفاجئ وكبير قد يؤدي إلى خسارة تساوي المبلغ المستثمر. 2) أن خسارة المستثمر قد لا تقتصر على كامل المبلغ الذي استثمره أو أودعه أصلاً، وأنه قد يضطر إلى دفع المزيد.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 15$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-027$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$16) دخل الاستثمار: إذا وُصفت ورقة مالية بأنها مناسبة لمستثمر يسعى بشكل خاص إلى الحصول على دخل من ورقته المالية، يجب تحذير المستثمر بحسب الحالة من الآتي: 1) أن دخل الورقة المالية يمكن أن يتغير. 2) أنه يمكن استخدام جزء من رأس المال المستثمر لدفع ذلك الدخل.$q$, article_ref = $q$لائحة مؤسسات السوق المالية، الملحق (5-1) البند 16$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), null),
  regulatory_source_id = $q$sa:CMA$q$, source_url = $q$https://cma.gov.sa/RulesRegulations/Regulations/Documents/the_Capital_Market_Institutions_Regulations_ar.pdf$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-CMA-028$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (1): على المؤسسات المالية بذل العناية اللازمة عند الإعلان عن المنتجات والخدمات من حيث محتوى الإعلان وطريقته، وتجنب استخدام أساليب مغرية أو مضللة أو غير دقيقة، وعدم المبالغة في عرض مميزات تلك المنتجات أو الخدمات المعلن عنها، ويجب أن تكون كافة العبارات والأرقام المستخدمة سهلة الفهم وبخط واضح ومقروء بما في ذلك الهوامش العلوية أو السفلية.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (1)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-01$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (2): يجب أن تكون اللغة العربية هي اللغة الأساسية المستخدمة في الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، ويستثنى من ذلك الإعلانات الموجهة لغير الناطقين باللغة العربية مع الالتزام التام بما ورد في هذه الضوابط.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (2)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المؤسسات المالية، باستثناء الإعلانات الموجهة لغير الناطقين باللغة العربية.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-02$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 1.3 اسم وشعار وبيانات الاتصال بالمؤسسة المالية.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (1)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-1$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 2.3 اسم المنتج أو الخدمة المُعلن عنها.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (2)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-2$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 3.3 الشروط والأحكام الأساسية.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (3)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-3$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 4.3 شريحة العملاء و/ أو المستهلكين المستهدفين.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (4)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-4$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 5.3 كافة مبالغ الرسوم والعمولات المتعلقة باستخدام الخدمة أو المنتج شاملةً ضريبة القيمة المضافة، وإذا كان الإعلان عن وثيقة تأمين يجب أن يتم الإيضاح ما إذا كان السعر شاملاً كافة الرسوم أم لا.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (5)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-5$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 6.3 الحد الأدنى من العمليات/ المتطلبات اللازمة للاستفادة من المنتج أو الخدمة - إن وُجدت -.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (6)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-6$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 7.3 شرحاً للرموز المختصرة المشار اليها في الإعلان صراحةً بلغة الإعلان.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (7)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-7$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 8.3 إذا كان الإعلان عن منتج أو خدمة تمويلية، يجب أن يتضمن بيان معدل النسبة السنوية (APR) ومدة التمويل بشكل واضح للعميل و/ أو المستهلك – إن وجدت -، ولا يجب أن يتضمن الإعلان معدلات أخرى لكلفة الأجل. وفي حال الإعلان عن منتج تمويل عقاري؛ فيجب توضيح أن كلفة الأجل متغيرة أو ثابتة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (8)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التمويلية، ومنها التمويل العقاري.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-8$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (3): على المؤسسات المالية استيفاء متطلبات الإعلان عن أي منتج أو خدمة والتي تشمل كحد أدنى الآتي: … 9.3 مع مراعاة الفقرة (5-3) من المادة (5) يجب أن يشير الإعلان إلى أن المؤسسة المالية خاضعة لرقابة وإشراف البنك المركزي.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (3) الفقرة (9)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-03-9$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (4): مع مراعاة ما ورد في المادة (3) أعلاه، يتعيّن على المؤسسات المالية عند الإعلان عن أية عروض ترويجية، تضمين آلية الاستفادة من تلك العروض بطريقة واضحة تسهل على العملاء والمستهلكين تلقيها مع توضيح فترة بداية العرض ونهايته.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (4)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات العروض الترويجية للمؤسسات المالية.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-04$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (5): يُحظّر على المؤسسات المالية عند الإعلان القيام بالآتي: … 1-5 تقديم عرض أو بيان أو ادعاء غير صحيح أو أن يكون مصوغاً بعبارات من شأنها أن تؤدي بطريقة مباشرة أو غير مباشرة الى خداع أو تضليل العملاء و/ أو المستهلكين.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (5) الفقرة (1)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-05-1$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (5): يُحظّر على المؤسسات المالية عند الإعلان القيام بالآتي: … 2-5 تقديم إعلان يتضمن انتهاك لحقوق الملكية الفكرية أو استعمال علامة مقلدة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (5) الفقرة (2)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-05-2$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (5): يُحظّر على المؤسسات المالية عند الإعلان القيام بالآتي: … 3-5 استخدام اسم و/ أو شعار البنك المركزي في إعلاناتها.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (5) الفقرة (3)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-05-3$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (5): يُحظّر على المؤسسات المالية عند الإعلان القيام بالآتي: … 4-5 تقديم إعلان يؤدي إلى إحداث لبس مع منتجات أو خدمات أو أسماء أخرى.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (5) الفقرة (4)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-05-4$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (5): يُحظّر على المؤسسات المالية عند الإعلان القيام بالآتي: … 5-5 المساس بالنظام العام والآداب العامة أو الإساءة لقيم وعادات المجتمع. 6-5 الإشارة في معنى الإعلان إلى التحريض على ارتكاب الجرائم أو إلى أي تمييز عنصري أو إثارة النزعات المذهبية او الطائفية أو القبلية أو المناطقية أو غيرها من نزاعات التعصب.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (5) الفقرتان (5) و(6)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-05-5$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (5): يُحظّر على المؤسسات المالية عند الإعلان القيام بالآتي: … 8-5 استخدام صور تمثل وجه أو مظهر أو جزء من وجه أو مظهر لعملة ورقية أو معدنية أو بلاستيكية متداولة نظاماً في المملكة العربية السعودية دون الحصول على عدم ممانعة من الجهات المختصة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (5) الفقرة (8)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المؤسسات المالية التي تستخدم صور العملة السعودية المتداولة.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-05-8$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (5): يُحظّر على المؤسسات المالية عند الإعلان القيام بالآتي: … 7-5 الإعلان عن منتجات أو خدمات غير مشروعة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (5) الفقرة (7)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SA-BANK-022$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (6): في حال كان المنتج أو الخدمة المعلن عنها مسعرة بالعملات الأجنبية أو في حال كانت قيمة المنتج أو الخدمة المعلن عنها تتأثر بسعر صرف العملات الأجنبية، فيجب أن يحتوي الإعلان على العبارة الآتية: "يمكن لسعر المنتج/ الخدمة التأثر بالتغيُّرات في سعر صرف العملات الأجنبية" على أن تكون العبارة بخط واضح ومقروء.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (6)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$منتجات أو خدمات مسعّرة بعملات أجنبية أو تتأثر قيمتها بسعر صرفها.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-06$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (7): يجب على المؤسسات المالية عند الإشارة إلى أن المنتج أو الخدمة تُقدم مجاناً، أن توضح ذلك بعبارة صريحة مع تحديد الفئة المستهدفة من المنتج أو الخدمة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (7)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$الإعلانات التي تشير إلى أن المنتج أو الخدمة مجانية.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-07$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (8): يجب أن تراعي المؤسسة المالية عند الإعلان عن منتجاتها وخدماتها، عدم الإضرار بسمعة القطاع المالي ومصالح المؤسسات المالية الأخرى أو التقليل منها، أو الإخلال بمبدأ المنافسة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (8)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-08$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (9): يُحظّر على المؤسسات المالية استخدام المعلومات والبيانات الشخصية التي تخص العملاء ضمن المواد الإعلانية إلا بعد الحصول على الموافقة الكتابية منهم.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (9)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$الإعلانات التي تستخدم معلومات أو بيانات شخصية لعملاء المؤسسة.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-09$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (10): يُحظّر على المؤسسات المالية إرسال أي إعلان لمنتجات تأمينية أو ائتمانية غير مناسبة للعملاء و/ أو المستهلكين الأفراد الذين تقل أعمارهم عن (ثمانية عشرة) عاماً هجرية.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (10)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات التأمينية أو الائتمانية المرسلة لأفراد تقل أعمارهم عن 18 عاماً هجرية.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-10$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (11): يجب على المؤسسات المالية الحصول على موافقة العميل كتابياً أو الكترونياً بشأن رغبته في استقبال الإعلانات المُرسلة له حسب القنوات التي يُفضلها العميل، وأن تمنح الحق للعميل بشكل دائم في رفض استقبال هذه الإعلانات بكل سهولة وبطرق واضحة ومحددة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (11)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$الإعلانات المرسلة مباشرة إلى العملاء (رسائل، بريد، إشعارات).$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-11$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (12): تكون الإعلانات وما تضمنته من عروض أو مواصفات أو مزايا ملزمة على المؤسسات المالية، ويجب تضمين المواصفات المُعلن عنها ضمن العقد أو الاتفاقية أو الوثيقة أو ما في حكمها.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (12)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-12$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (13): تكون الإعلانات عبر القنوات الرسمية والموثوقة للمؤسسات المالية و/ أو عبر طرف ثالث مرخص له من الجهة المختصة، وعلى المؤسسات المالية التأكد من التزام الطرف الثالث بهذه الضوابط والتعليمات ذات العلاقة، وتتحمل المؤسسات المالية المسؤولية في حال عدم التزام الطرف الثالث بها.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (13)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المؤسسات المالية المنشورة عبر قنواتها أو عبر طرف ثالث، ومنهم صنّاع المحتوى.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-13$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (14): يجب على المؤسسات المالية تطوير سياسة خاصة بالإعلانات تتوافق مع هذه الضوابط والأنظمة والتعليمات الصادرة عن البنك المركزي والجهات المختصة، وكذلك التحقق من تطبيقها، وتحديثها متى ما دعت الحاجة إلى ذلك وبحدٍ أدنى مرة واحدة كل ثلاث سنوات.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (14)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-14$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (15): على إدارة الالتزام أو من يقوم بعملها في المؤسسة المالية مراجعة المواد الإعلانية والموافقة عليها كتابياً قبل نشرها بعد التأكد من موافقتها لأحكام هذه الضوابط وجميع الأنظمة واللوائح والتعليمات ذات العلاقة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (15)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-15$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (16): مع عدم الإخلال باختصاصات الجهات المعنية في حال مخالفة الأنظمة الأخرى، تُعد المؤسسة المالية مسؤولة في حال تضمن محتوى إعلانها لأي مخالفة.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (16)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-16$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;
update public.rules set
  official_text_ar = $q$المادة (17): للبنك المركزي إلزام المؤسسات المالية التي لا تتقيد بالتعليمات الواردة في هذه الضوابط أو التعليمات ذات العلاقة بسحب الإعلان خلال يوم عمل واحد من إخطار البنك المركزي لها بذلك.$q$, article_ref = $q$ضوابط الإعلان عن المنتجات والخدمات المقدمة من المؤسسات المالية، المادة (17)$q$,
  applicability_ar = coalesce(nullif(applicability_ar, ''), $q$إعلانات المنتجات والخدمات التي تقدمها المؤسسات المالية المرخص لها من البنك المركزي السعودي.$q$),
  regulatory_source_id = $q$sama-adv-rules-2023$q$, source_url = $q$https://rulebook.sama.gov.sa/ar/node/1715$q$,
  change_reason = $q$C3 (2026-11-29): النص الرسمي منقول حرفياً من المصدر الحكومي المذكور (نُسخ في 2026-11-23، الدفعة D220 التي أُلغي تفعيلها). القاعدة غير مراجعة قانونياً؛ تُستخدم للتقييم الاستشاري فقط إذا استوفت معايير الحالة «استشارية».$q$
where code = $q$SAMA-ADV-17$q$ and rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and review_state = 'draft' and official_text_ar is null;

-- ---- 4. Advisory selection (explicit criteria, applied to data) ----------------------------------------------------
-- A draft rule of the published rulebook (or of the 2026.11-v2 release, which seed.sql publishes on a fresh install)
-- becomes `advisory` when ALL hold:
--   (a) its regulatory source is on a government domain (*.gov.sa);
--   (b) it carries the official Arabic text, or it is the canonical side of a mapping verified against the official
--       texts (rule_mappings.verified_classification, 20261118080900);
--   (c) it is machine-evaluable: check_mode content/hybrid (v2 rules without check_mode: check_kind llm,
--       deterministic or hybrid). workflow/document rules need records a human holds and stay draft;
--   (d) it is not a verified duplicate of another rule that has the official text (only one of a pair is evaluated).
update public.rules r set review_state = 'advisory',
  change_reason = $q$C3 (2026-11-29): «استشارية» — مصدر حكومي، نص رسمي أو ربط موثّق، قابلة للتقييم الآلي. ليست مراجعة قانونية؛ نتائجها تحذيرات استشارية لا مخالفات.$q$
from public.regulatory_sources s
where s.id = r.regulatory_source_id
  and r.rulebook_version_id in (select id from public.rulebook_versions where status = 'published' or id = '22222222-2222-2222-2222-222222222222')
  and r.review_state = 'draft' and r.is_active
  and s.url ~* '^https://([a-z0-9-]+\.)*gov\.sa(/|$)'
  and (coalesce(trim(r.official_text_ar), '') <> ''
       or exists (select 1 from public.rule_mappings m where m.old_code = r.code and m.verified_classification in ('verified_equivalent', 'superseded_by_official')))
  and (r.check_mode in ('content', 'hybrid') or (r.check_mode is null and r.check_kind in ('llm', 'deterministic', 'hybrid')))
  and not exists (
    select 1 from public.rule_mappings m join public.rules c on c.code = m.old_code and c.rulebook_version_id = r.rulebook_version_id
    where m.new_code = r.code and m.verified_classification in ('verified_equivalent', 'superseded_by_official')
      and coalesce(trim(c.official_text_ar), '') <> '');

-- ---- 5. Seeded creator rules (copied into the published rulebook by seed.sql on a fresh install, so seed.sql calls
--         this again after v2_publish_rulebook). Idempotent. ------------------------------------------------------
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
select public.c3_fix_rule_metadata();

-- ---- 6. Coverage readers -------------------------------------------------------------------------------------------
-- Every coverage number shown in a UI comes from here: per authority and sector, rules by effective status, for the
-- published rulebook. sector = the rule's applicability.sectors, else its pack's default sectors, else 'general'.
-- A rule with several sectors is counted once in each of them (sum over sectors ≠ number of rules; group by
-- authority only for totals — or use authority_coverage).
create or replace function public.rulebook_coverage()
returns table (authority text, sector text, effective_status text, rules integer)
language sql stable security definer set search_path = '' as $$
  with v as (select id from public.rulebook_versions where status = 'published' order by published_at desc nulls last limit 1),
  r as (
    select coalesce(p.authority, 'OTHER') as authority, p.default_sectors,
           case when jsonb_typeof(r.applicability->'sectors') = 'array' and jsonb_array_length(r.applicability->'sectors') > 0
                then array(select jsonb_array_elements_text(r.applicability->'sectors')) end as rule_sectors,
           public.rule_effective_status(r.review_state, r.is_active, r.legal_status, r.pack) as st
    from public.rules r left join public.rule_packs p on p.code = r.pack
    where r.rulebook_version_id in (select id from v))
  select r.authority, s.sector, r.st, count(*)::integer
  from r cross join lateral unnest(coalesce(r.rule_sectors, nullif(r.default_sectors, '{}'), array['general'])) as s(sector)
  group by 1, 2, 3
  order by 1, 2, 3
$$;
revoke all on function public.rulebook_coverage() from public;
grant execute on function public.rulebook_coverage() to anon, authenticated, service_role;

-- authority_coverage keeps its columns (active_rules = evaluated with normal findings: system + applied +
-- applied_illustrative; draft_rules = draft + legal_review) and adds advisory_rules. in_force_sources counts only
-- sources whose official text was opened. Status through the canonical function only.
drop function if exists public.authority_coverage();
create function public.authority_coverage()
returns table (authority text, packs jsonb, active_rules integer, draft_rules integer, in_force_sources integer, advisory_rules integer)
language sql stable security definer set search_path = '' as $$
  with v as (select id from public.rulebook_versions where status = 'published' order by published_at desc nulls last limit 1),
  r as (select r.pack, public.rule_effective_status(r.review_state, r.is_active, r.legal_status, r.pack) as st
        from public.rules r where r.rulebook_version_id in (select id from v))
  select p.authority,
         jsonb_agg(jsonb_build_object('code', p.code, 'name_ar', p.name_ar, 'name_en', p.name_en,
           'active', (select count(*) from r where r.pack = p.code and r.st in ('system', 'applied', 'applied_illustrative')),
           'advisory', (select count(*) from r where r.pack = p.code and r.st = 'advisory'),
           'draft', (select count(*) from r where r.pack = p.code and r.st in ('draft', 'legal_review'))) order by p.code),
         (select count(*) from r join public.rule_packs q on q.code = r.pack
           where q.authority = p.authority and r.st in ('system', 'applied', 'applied_illustrative'))::integer,
         (select count(*) from r join public.rule_packs q on q.code = r.pack
           where q.authority = p.authority and r.st in ('draft', 'legal_review'))::integer,
         (select count(*) from public.regulatory_sources s where s.authority = p.authority and s.status = 'in_force'
            and s.verification = 'official_text_opened')::integer,
         (select count(*) from r join public.rule_packs q on q.code = r.pack
           where q.authority = p.authority and r.st = 'advisory')::integer
  from public.rule_packs p
  where p.authority not in ('INTERNAL', 'OTHER')
  group by p.authority
$$;
revoke all on function public.authority_coverage() from public;
grant execute on function public.authority_coverage() to anon, authenticated, service_role;
