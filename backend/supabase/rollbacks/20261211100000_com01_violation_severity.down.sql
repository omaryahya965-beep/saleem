-- Rollback of 20261211100000_com01_violation_severity.sql: COM-01 back to 'warning' in the published rulebook.
update public.rules r
set default_severity = 'warning',
    change_reason = $q$Rollback D254: الشدة الافتراضية أُعيدت إلى تنبيه.$q$
from public.rulebook_versions v
where v.id = r.rulebook_version_id
  and v.is_active
  and r.code = 'COM-01'
  and r.default_severity <> 'warning';
