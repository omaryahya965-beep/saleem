import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, ScrollText } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Page,
  PageHeader,
  Select,
  Skeleton,
  toast,
} from "@/components/ui";
import { useI18n, type TKey } from "@/i18n";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { downloadFile } from "@/lib/api/features";

import { AUDIT_ROLES, AUDIT_SHOWN, fetchAudit, fetchWholeAudit, toCsv } from "@/lib/api/review";
import { bothCalendars } from "./model";

const EVENT_TYPES = [
  "created",
  "version_added",
  "analysis_done",
  "analysis_failed",
  "submitted",
  "opened",
  "assigned",
  "decided",
  "escalated",
  "legal_responded",
  "archived",
];

/** /audit — review events of the ACTIVE workspace (D241), for the roles the navigation gives it: owner, admin,
 * compliance lead and viewer (auditor). RLS (can_read_promotion) is the real gate. */
export function AuditPage() {
  const { t, lang } = useI18n();
  const picker = useOrgPicker();
  const orgs = picker.orgs;
  const orgId = picker.mode === "organization" ? picker.orgId : "";
  const allowed = Boolean(picker.role && AUDIT_ROLES.includes(picker.role));
  const managed = (orgs.data ?? []).filter((o) => o.id === orgId);
  const [eventType, setEventType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const audit = useQuery({
    queryKey: ["audit", orgId, eventType, from, to],
    queryFn: () => fetchAudit({ orgId, eventType, from, to }),
    enabled: Boolean(orgId) && allowed,
  });
  const members = new Map(
    (managed.find((o) => o.id === orgId)?.org_members ?? []).map((m) => [
      m.user_id,
      m.display_name || m.email || m.user_id,
    ]),
  );
  const label = (type: string) => {
    const k = `review.history.event.${type}` as TKey;
    const v = t(k);
    return v === k ? type : v;
  };
  // The page shows the newest events; the file always holds every matching one.
  const more = (audit.data?.length ?? 0) >= AUDIT_SHOWN;
  const exportCsv = async () => {
    const rows = more ? await fetchWholeAudit({ orgId, eventType, from, to }) : (audit.data ?? []);
    downloadFile(
      `saleem-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      toCsv(
        rows.map((e) => ({
          created_at: e.created_at,
          event: e.event_type,
          promotion_id: e.promotion_id,
          submission_id: e.submission_id,
          actor: e.actor_id ? (members.get(e.actor_id) ?? e.actor_id) : "",
          from_status: e.from_status,
          to_status: e.to_status,
          payload: e.payload,
        })),
      ),
      "text/csv;charset=utf-8",
    );
  };
  const download = useMutation({
    mutationFn: exportCsv,
    onError: () => toast.error(t("errors.generic")),
  });

  if (orgs.isPending)
    return (
      <Page>
        <Skeleton className="h-40 w-full rounded-lg" />
      </Page>
    );
  if (!orgId || !allowed)
    return (
      <Page narrow>
        <EmptyState
          page
          icon={<ScrollText />}
          title={t("review.audit.title")}
          body={t("review.audit.onlyManagers")}
        />
      </Page>
    );
  return (
    <Page className="flex flex-col gap-6">
      <PageHeader
        title={t("review.audit.title")}
        description={t("review.audit.subtitle")}
        actions={
          <Button
            variant="secondary"
            icon={<Download />}
            disabled={!audit.data?.length}
            loading={download.isPending}
            onClick={() => download.mutate()}
          >
            {t("review.audit.export")}
          </Button>
        }
      />
      <Card className="grid gap-4 sm:grid-cols-4">
        <Field label={t("review.audit.eventType")}>
          <Select value={eventType} onChange={(e) => setEventType(e.target.value)}>
            <option value="">{t("promo.allOption")}</option>
            {EVENT_TYPES.map((e) => (
              <option key={e} value={e}>
                {label(e)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("review.audit.from")}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t("review.audit.to")}>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </Card>
      {audit.isPending ? (
        <Skeleton className="h-32 w-full rounded-lg" />
      ) : !audit.data?.length ? (
        <EmptyState icon={<ScrollText />} title={t("review.audit.empty")} />
      ) : (
        <>
          {more && (
            <p className="text-sm text-fg-muted">{t("review.audit.newest", { n: AUDIT_SHOWN })}</p>
          )}
          <ul
            className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface"
            data-testid="audit-list"
          >
            {audit.data.map((e) => (
              <li
                key={e.id}
                className="flex flex-col gap-1 p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="font-medium text-fg">{label(e.event_type)}</span>
                <span className="text-fg-muted">
                  {e.actor_id ? (members.get(e.actor_id) ?? "—") : "—"}
                </span>
                <Link
                  to="/promotions/$id"
                  params={{ id: e.promotion_id }}
                  className="text-green hover:underline"
                >
                  {t("review.audit.promotion")}
                </Link>
                <span className="text-xs text-fg-muted">{bothCalendars(e.created_at, lang)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Page>
  );
}
