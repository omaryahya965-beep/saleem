// The organisation home for every role (FE redesign; supersedes the RoleHome + RoleWorkload + WorkSummary stack and
// the legacy checks list, D219/D221). One header with the role's single primary action, one prioritised «needs your
// attention» list (roleAgenda), and one side block for the role's own context. Nothing repeats the sidebar. Every row
// and number comes from advertisements the caller can read (RLS) or from workspace_overview (managers and the viewer
// only); nothing outside the role's scope is fetched.
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarClock, CheckCircle2, Plus, Scale, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge, Button, Card, EmptyState, Page, Skeleton, StatusChip } from "@/components/ui";
import { ApiErrorState } from "@/components/feedback/ApiErrorState";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { supabase } from "@/lib/supabase";
import type { OrgRole } from "@/lib/permissions";
import { canSeePage } from "@/components/layout/navModel";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { MyPartnerLinks } from "@/features/enterprise/MyPartnerLinks";
import { useWorkspaceOverview } from "./WorkspaceOverview";
import {
  homeKind,
  recentDecisions,
  roleAgenda,
  type AgendaReason,
  type AgendaRow,
  type HomeKind,
} from "./roleAgenda";
import { cn } from "@/lib/utils";

const OVERVIEW_ROLES: OrgRole[] = ["owner", "admin", "compliance_lead", "viewer"];
const LIST_MAX = 8;
const OPEN = new Set(["pending_review", "in_review", "escalated"]);

/**
 * The role's one primary action in the header. Partners have none here: the external uploader submits through the
 * partner-link card below, and the external reviewer only reads what is shared.
 */
function primaryAction(role: OrgRole): { to: string; key: string; icon?: ReactNode } | null {
  if (role === "owner" || role === "admin" || role === "creator")
    return { to: "/new", key: "new", icon: <Plus aria-hidden="true" /> };
  if (role === "compliance_lead" || role === "reviewer") return { to: "/queue", key: "queue" };
  if (role === "legal") return { to: "/queue", key: "legal" };
  if (role === "viewer") return { to: "/audit", key: "audit" };
  return null;
}

const REASON_TONE: Partial<
  Record<AgendaReason, "violation" | "warning" | "neutral" | "processing">
> = {
  overdue: "violation",
  changes: "violation",
  unassigned: "warning",
  escalated: "warning",
  conditional: "warning",
  verify: "warning",
  legalOpen: "warning",
  resubmitted: "processing",
};

export function OrgHome() {
  const { t } = useI18n();
  const { user } = useAuth();
  const picker = useOrgPicker();
  const role = picker.role;
  // Partners cannot read the organisation row: the page is then titled by the workspace, not a blank name.
  const orgName = picker.orgs.data?.find((o) => o.id === picker.orgId)?.name ?? null;
  const rows = useQuery({
    queryKey: ["role-workload", picker.orgId, user?.id],
    enabled: Boolean(picker.orgId && user && role && role !== "external_reviewer"),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("promotions")
        .select(
          "id, title, review_status, assigned_reviewer_id, owner_id, escalated_to, deadline_at, submitted_at, first_decision_at, updated_at",
        )
        .eq("org_id", picker.orgId!)
        .order("updated_at", { ascending: false })
        .limit(1000);
      if (error) throw new Error(error.message);
      return (data ?? []) as AgendaRow[];
    },
  });
  if (!role || !user) return null;
  const kind = homeKind(role);
  const action = primaryAction(role);
  const allowed =
    action &&
    (action.to === "/new" || action.to === "/queue"
      ? canSeePage(action.to === "/new" ? "new" : "queue", {
          role,
          flags: {},
          platformAdmin: false,
        })
      : true);

  return (
    <Page className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4" data-testid="role-home">
        <div className="flex min-w-0 flex-col gap-1">
          {orgName && <p className="text-sm text-fg-muted">{t("work.home.eyebrow")}</p>}
          <h1 className="truncate text-2xl font-bold text-ink sm:text-3xl">
            <bdi>{orgName ?? t("work.home.eyebrow")}</bdi>
          </h1>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-fg">
              {t("work.home.youAre", { role: t(`org.roles.${role}` as TKey) })}
            </span>
            {role === "viewer" && <Badge variant="outline">{t("work.home.readOnly")}</Badge>}
          </p>
          <p className="max-w-2xl text-sm leading-relaxed text-fg-muted">
            {t(`rolesPage.desc.${role}` as TKey)}
          </p>
        </div>
        {action && allowed && (
          <Button asChild data-testid="home-primary">
            <Link to={action.to}>
              {action.icon}
              {t(`work.home.action.${action.key}` as TKey)}
            </Link>
          </Button>
        )}
      </header>

      {kind === "externalReviewer" ? (
        <EmptyState
          icon={<Scale />}
          title={t("dash3.externalReviewer")}
          body={t("dash3.externalReviewerBody")}
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-6">
            {role === "external_uploader" && <MyPartnerLinks />}
            {rows.isError ? (
              <ApiErrorState
                title={t("work.home.loadError")}
                error={rows.error}
                onRetry={() => void rows.refetch()}
              />
            ) : rows.isPending ? (
              <Card>
                <Skeleton className="h-64" />
              </Card>
            ) : (
              <AgendaCard kind={kind} role={role} rows={rows.data} me={user.id} />
            )}
          </div>
          <aside className="flex flex-col gap-6 empty:hidden">
            <SideBlock kind={kind} role={role} rows={rows.data ?? []} me={user.id} />
          </aside>
        </div>
      )}
    </Page>
  );
}

function AgendaCard({
  kind,
  role,
  rows,
  me,
}: {
  kind: HomeKind;
  role: OrgRole;
  rows: AgendaRow[];
  me: string;
}) {
  const { t, formatDate } = useI18n();
  const agenda = roleAgenda(role, rows, me);
  const [filter, setFilter] = useState<AgendaReason | null>(null);
  const items = agenda.items.filter((i) => !filter || i.reason === filter);
  const shown = items.slice(0, LIST_MAX);
  const now = new Date();
  const listTo = ["manager", "reviewer", "legal"].includes(kind) ? "/queue" : "/promotions";
  // Filters only where they help: two or more non-empty categories (no wall of zeros).
  const present = agenda.reasons.filter((r) => r.n > 0);
  const unassigned = rows.filter((r) => OPEN.has(r.review_status) && !r.assigned_reviewer_id);
  const emptyKey = role === "external_uploader" ? "partner" : kind;
  return (
    <Card className="flex flex-col gap-4" data-testid="role-workload">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{t(`work.home.title.${kind}` as TKey)}</h2>
        <Link
          to={listTo}
          className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-green hover:underline focus-visible:outline-2 focus-visible:outline-green"
        >
          {t(listTo === "/queue" ? "work.home.openQueue" : "work.home.allAds")}
          <ArrowLeft aria-hidden="true" className="size-3.5 ltr:rotate-180" />
        </Link>
      </div>
      {present.length > 1 && (
        <div
          role="group"
          aria-label={t(`work.home.title.${kind}` as TKey)}
          className="flex flex-wrap gap-1.5"
        >
          <FilterPill active={!filter} onClick={() => setFilter(null)} n={agenda.items.length}>
            {t("work.home.all")}
          </FilterPill>
          {present.map((r) => (
            <FilterPill
              key={r.reason}
              active={filter === r.reason}
              onClick={() => setFilter(r.reason)}
              n={r.n}
              testId={`agenda-filter-${r.reason}`}
            >
              {t(`work.home.reason.${r.reason}` as TKey)}
            </FilterPill>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <div className="flex flex-col gap-2 rounded-[14px] bg-sunken/60 px-4 py-5 text-sm text-fg-muted">
          <p className="flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-green" />
            {t(`work.home.empty.${emptyKey}` as TKey)}
          </p>
          {kind === "reviewer" && unassigned.length > 0 && (
            <p className="ps-7">{t("work.home.unassignedHint", { n: unassigned.length })}</p>
          )}
        </div>
      ) : (
        <ul className="-mx-2 flex flex-col divide-y divide-border" data-testid="agenda-list">
          {shown.map(({ row, reason }) => {
            const late = Boolean(row.deadline_at && new Date(row.deadline_at) < now);
            return (
              <li key={row.id}>
                <Link
                  to="/promotions/$id"
                  params={{ id: row.id }}
                  className="group flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] px-2 py-3 hover:bg-sunken/60 focus-visible:outline-2 focus-visible:outline-green"
                >
                  <span className="min-w-0 flex-1 basis-48 truncate font-medium group-hover:text-green">
                    <bdi>{row.title}</bdi>
                  </span>
                  <span className="flex items-center gap-2">
                    {row.deadline_at && reason !== "decided" && (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 text-xs",
                          late ? "text-red" : "text-fg-muted",
                        )}
                      >
                        <CalendarClock aria-hidden="true" className="size-3.5" />
                        {t("work.home.due", { date: formatDate(row.deadline_at) })}
                      </span>
                    )}
                    {reason === "decided" ? (
                      <Badge>{t(`promo.reviewStatus.${row.review_status}` as TKey)}</Badge>
                    ) : (
                      <StatusChip tone={REASON_TONE[reason] ?? "neutral"} size="sm">
                        {t(`work.home.reason.${reason}` as TKey)}
                      </StatusChip>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > shown.length && (
        <p className="text-sm text-fg-muted">
          {t("work.home.more", { n: items.length - shown.length })}
        </p>
      )}
      {kind === "maker" && agenda.items.some((i) => i.reason === "changes") && (
        <p className="flex items-start gap-2 text-sm text-fg-muted">
          <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green" />
          {t("dash3.fixHint")}
        </p>
      )}
    </Card>
  );
}

function FilterPill({
  active,
  onClick,
  n,
  testId,
  children,
}: {
  active: boolean;
  onClick: () => void;
  n: number;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-green",
        active ? "border-ink bg-ink text-white" : "border-border bg-surface hover:bg-sunken",
      )}
    >
      {children}
      <span className="tabular-nums text-xs opacity-75">{n}</span>
    </button>
  );
}

function AdList({ title, rows, testId }: { title: string; rows: AgendaRow[]; testId?: string }) {
  const { t } = useI18n();
  if (!rows.length) return null;
  return (
    <Card className="flex flex-col gap-1" data-testid={testId}>
      <h2 className="mb-1 text-sm font-bold">{title}</h2>
      <ul className="-mx-2 flex flex-col">
        {rows.map((r) => (
          <li key={r.id}>
            <Link
              to="/promotions/$id"
              params={{ id: r.id }}
              className="flex items-center justify-between gap-2 rounded-[10px] px-2 py-2 text-sm hover:bg-sunken focus-visible:outline-2 focus-visible:outline-green"
            >
              <span className="min-w-0 truncate">
                <bdi>{r.title}</bdi>
              </span>
              <Badge className="shrink-0">
                {t(`promo.reviewStatus.${r.review_status}` as TKey)}
              </Badge>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * The role's own context beside the list. It never repeats the sidebar: managers and the auditor see who holds the
 * open cases; reviewers and legal see the organisation's latest ads; creators and partners the latest decisions on
 * their own ads.
 */
function SideBlock({
  kind,
  role,
  rows,
  me,
}: {
  kind: HomeKind;
  role: OrgRole;
  rows: AgendaRow[];
  me: string;
}) {
  const { t } = useI18n();
  const picker = useOrgPicker();
  const overview = useWorkspaceOverview(
    picker.orgId ?? "",
    Boolean(picker.orgId && OVERVIEW_ROLES.includes(role)),
  );

  if (kind === "maker")
    return (
      <AdList
        title={t("work.home.decisions")}
        rows={recentDecisions(rows, me)}
        testId="recent-decisions"
      />
    );
  if (kind === "reviewer" || kind === "legal")
    return <AdList title={t("work.home.latest")} rows={rows.slice(0, 5)} testId="latest-ads" />;
  if (!OVERVIEW_ROLES.includes(role)) return null;

  const workload = overview.data?.workload.filter((w) => w.open > 0) ?? [];
  return (
    <Card className="flex flex-col gap-2" data-testid="team-workload">
      <h2 className="text-sm font-bold">{t("work.home.workload")}</h2>
      {overview.isPending ? (
        <Skeleton className="h-20" />
      ) : workload.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("work.home.workloadEmpty")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {workload.slice(0, 6).map((w) => (
            <li key={w.user_id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                {w.name ?? "—"}{" "}
                <span className="text-fg-muted">· {t(`org.roles.${w.role}` as TKey)}</span>
              </span>
              <span className="tabular-nums font-medium">{w.open}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
