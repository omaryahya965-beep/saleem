-- D254 (owner, 2026-12-11): COM-01 «عدم الادعاءات الكاذبة أو المضللة في الإعلانات» is a prohibition («يُمنع الادعاء
-- الصحي أو المالي المطلق أو المضلل») but was seeded with default_severity 'warning'. evaluate.ts keeps a model-judged
-- finding of a 'warning' rule as a warning («subjective» rule), so a clear absolute claim («يزيل التصبغات تماماً خلال
-- ثلاثة أيام»، «النتيجة مضمونة») was shown as تنبيه. The other prohibitions (CNT-01, CNT-02, CNT-05, MAW-01, AI-01)
-- are already 'violation'. This changes the severity only: review_state, legal_status and the text are untouched, and
-- the existing caps still apply (weak evidence, unclear speech, unverified citation → warning).
-- Archived rulebook versions keep their historical value. Idempotent. seed.sql carries the same value for fresh installs.
-- Rollback: rollbacks/20261211100000_com01_violation_severity.down.sql.
update public.rules r
set default_severity = 'violation',
    change_reason = $q$D254 (2026-12-11): القاعدة حظر صريح («يُمنع»)، فالادعاء المطلق أو المضلل مخالفة لا تنبيه. تغيّرت الشدة الافتراضية فقط؛ حالة المراجعة والنص دون تغيير.$q$
from public.rulebook_versions v
where v.id = r.rulebook_version_id
  and v.is_active
  and r.code = 'COM-01'
  and r.default_severity <> 'violation';
