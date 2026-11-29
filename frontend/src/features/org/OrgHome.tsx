// The organisation home for every role (D249 business shell; supersedes the first FE redesign, the RoleHome +
// RoleWorkload + WorkSummary stack and the legacy checks list, D219/D221). One layout, tuned per role:
//
//   1. a greeting with the role and what it does (the organisation itself is in the sidebar's workspace card);
//   2. the role's work as a row of counters that are also the filters of the list below (only for roles with more
//      than one kind of work, never a wall of zeros);
//   3. «needs your attention»: one prioritised list (roleAgenda), each row with its reason and deadline;
//   4. a side column with the role's own context: the advertisement pipeline by status (managers, the auditor, and
//      makers for their own ads), open cases per member, and the plan with its seats (owner and admin).
//
// The role's main action is the sidebar's top button (and the mobile bar's raised button), so the page never repeats
// it. Every number is counted from advertisements the caller can read (RLS), from workspace_overview (managers and
// the viewer only) or from my_subscription (owner and admin); nothing is estimated and nothing outside the role's
// scope is fetched.
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarClock, CheckCircle2, CreditCard, Scale, Sparkles } from "lucide-react";
import { useState } from "react";
import { Badge, Card, EmptyState, Page, Skeleton, StatusChip } from "@/components/ui";
import { ApiErrorState } from "@/components/feedback/ApiErrorState";
import { useI18n, type TKey } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { useMySubscription } from "@/lib/api/billing";
import { supabase } from "@/lib/supabase";
import type { OrgRole } from "@/lib/permissions";
import { useOrgPicker } from "@/features/libraries/orgPicker";
import { MyPartnerLinks } from "@/features/enterprise/MyPartnerLinks";
import { useWorkspaceOverview } from "./WorkspaceOverview";
import {
  homeKind,
  recentDecisions,
  roleAgenda,
  type Agenda,
  type AgendaReason,
  type AgendaRow,
  type HomeKind,
} from "./roleAgenda";
import { pipeline, type Stage } from "./pipeline";
import { cn } from "@/lib/utils";

const OVERVIEW_ROLES: OrgRole[] = ["owner", "admin", "compliance_lead", "viewer"];
const LIST_MAX = 8;
const OPEN = new Set(["pending_review", "in_review", "escalated"]);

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
  const [filter, setFilter] = useState<AgendaReason | null>(null);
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
  const name = (user.user_metadata?.["display_name"] as string | undefined)?.trim();
  const agenda = rows.data ? roleAgenda(role, rows.data, user.id) : null;

  return (
    <Page className="flex flex-col gap-6 sm:gap-8">
      <header className="flex flex-col gap-2" data-testid="role-home">
        <h1 className="text-2xl font-bold text-ink sm:text-[2rem] sm:leading-tight">
          {name ? t("work.home.hello", { name }) : t(`work.home.headline.${kind}` as TKey)}
        </h1>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="inline-flex items-center rounded-full bg-ink px-2.5 py-0.5 text-xs font-semibold text-white">
            {t(`org.roles.${role}` as TKey)}
          </span>
          {role === "viewer" && <Badge variant="outline">{t("work.home.readOnly")}</Badge>}
          <span className="text-fg-muted">{t(`rolesPage.desc.${role}` as TKey)}</span>
        </p>
      </header>

      {kind === "externalReviewer" ? (
        <EmptyState
          icon={<Scale />}
          title={t("dash3.externalReviewer")}
          body={t("dash3.externalReviewerBody")}
        />
      ) : (
        <>
          {agenda && (
            <ReasonTiles kind={kind} agenda={agenda} filter={filter} onFilter={setFilter} />
          )}
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex min-w-0 flex-col gap-6">
              {role === "external_uploader" && <MyPartnerLinks />}
              {rows.isError ? (
                <ApiErrorState
                  title={t("work.home.loadError")}
                  error={rows.error}
                  onRetry={() => void rows.refetch()}
                />
              ) : !agenda ? (
                <Card>
                  <Skeleton className="h-64" />
                </Card>
              ) : (
                <AgendaCard
                  kind={kind}
                  role={role}
                  agenda={agenda}
                  rows={rows.data ?? []}
                  filter={filter}
                  onClear={() => setFilter(null)}
                />
              )}
            </div>
            <aside className="flex flex-col gap-6 empty:hidden">
              <SideBlock kind={kind} role={role} rows={rows.data ?? []} me={user.id} />
            </aside>
          </div>
        </>
      )}
    </Page>
  );
}

/**
 * The role's kinds of work as counters; each one filters the list. Shown only when the role has more than one kind
 * (legal and the viewer have a single list, so a counter row would only repeat its length).
 */
function ReasonTiles({
  kind,
  agenda,
  filter,
  onFilter,
}: {
  kind: HomeKind;
  agenda: Agenda;
  filter: AgendaReason | null;
  onFilter: (r: AgendaReason | null) => void;
}) {
  const { t } = useI18n();
  if (agenda.reasons.length < 2) return null;
  return (
    <div
      role="group"
      aria-label={t(`work.home.title.${kind}` as TKey)}
      className={cn(
        "grid grid-cols-2 gap-3",
        agenda.reasons.length >= 4 ? "lg:grid-cols-4" : "sm:grid-cols-3",
      )}
    >
      {agenda.reasons.map((r) => {
        const active = filter === r.reason;
        const tone = REASON_TONE[r.reason];
        const hot = r.n > 0 && (tone === "violation" || tone === "warning");
        return (
          <button
            key={r.reason}
            type="button"
            aria-pressed={active}
            onClick={() => onFilter(active ? null : r.reason)}
            data-testid={`agenda-filter-${r.reason}`}
            className={cn(
              "group flex flex-col items-start gap-1 rounded-[16px] border p-4 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-green",
              active
                ? "border-ink bg-ink text-white"
                : "border-border bg-surface hover:border-line-strong",
            )}
          >
            <span
              className={cn(
                "text-[1.75rem] leading-none font-bold tabular-nums",
                active
                  ? "text-white"
                  : r.n === 0
                    ? "text-fg-muted/60"
                    : hot && tone === "violation"
                      ? "text-violation"
                      : hot
                        ? "text-amber-text"
                        : "text-ink",
              )}
            >
              {r.n}
            </span>
            <span className={cn("text-sm", active ? "text-white/85" : "text-fg-muted")}>
              {t(`work.home.reason.${r.reason}` as TKey)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function AgendaCard({
  kind,
  role,
  agenda,
  rows,
  filter,
  onClear,
}: {
  kind: HomeKind;
  role: OrgRole;
  agenda: Agenda;
  rows: AgendaRow[];
  filter: AgendaReason | null;
  onClear: () => void;
}) {
  const { t, formatDate } = useI18n();
  const items = agenda.items.filter((i) => !filter || i.reason === filter);
  const shown = items.slice(0, LIST_MAX);
  const now = new Date();
  const listTo = ["manager", "reviewer", "legal"].includes(kind) ? "/queue" : "/promotions";
  const unassigned = rows.filter((r) => OPEN.has(r.review_status) && !r.assigned_reviewer_id);
  const emptyKey = role === "external_uploader" ? "partner" : kind;
  return (
    <Card className="flex flex-col gap-3" padded={false} data-testid="role-workload">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 sm:px-6">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          {t(`work.home.title.${kind}` as TKey)}
          {filter && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 rounded-full bg-sunken px-2.5 py-0.5 text-xs font-medium text-fg hover:bg-line focus-visible:outline-2 focus-visible:outline-green"
            >
              {t(`work.home.reason.${filter}` as TKey)} ×
              <span className="sr-only">{t("work.home.all")}</span>
            </button>
          )}
        </h2>
        <Link
          to={listTo}
          className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-green hover:underline focus-visible:outline-2 focus-visible:outline-green"
        >
          {t(listTo === "/queue" ? "work.home.openQueue" : "work.home.allAds")}
          <ArrowLeft aria-hidden="true" className="size-3.5 ltr:rotate-180" />
        </Link>
      </div>
      {shown.length === 0 ? (
        <div className="mx-5 mb-5 flex flex-col gap-2 rounded-[14px] bg-sunken/70 px-4 py-6 text-sm text-fg-muted sm:mx-6 sm:mb-6">
          <p className="flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-green" />
            {t(`work.home.empty.${emptyKey}` as TKey)}
          </p>
          {kind === "reviewer" && unassigned.length > 0 && (
            <p className="ps-7">{t("work.home.unassignedHint", { n: unassigned.length })}</p>
          )}
        </div>
      ) : (
        <ul className="flex flex-col border-t border-border" data-testid="agenda-list">
          {shown.map(({ row, reason }) => {
            const late = Boolean(row.deadline_at && new Date(row.deadline_at) < now);
            return (
              <li key={row.id} className="border-b border-border last:border-b-0">
                <Link
                  to="/promotions/$id"
                  params={{ id: row.id }}
                  className="group flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3.5 outline-none hover:bg-sunken/60 focus-visible:bg-sunken sm:px-6"
                >
                  <span className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                    <span className="truncate font-semibold group-hover:text-green">
                      <bdi>{row.title}</bdi>
                    </span>
                    <span className="text-xs text-fg-muted">
                      {t(`promo.reviewStatus.${row.review_status}` as TKey)}
                      {row.submitted_at &&
                        ` · ${t("work.home.submitted", { date: formatDate(row.submitted_at) })}`}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    {row.deadline_at && reason !== "decided" && (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 text-xs",
                          late ? "font-semibold text-red" : "text-fg-muted",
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
                    <ArrowLeft
                      aria-hidden="true"
                      className="size-4 text-fg-muted opacity-0 transition-opacity group-hover:opacity-100 ltr:rotate-180"
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {(items.length > shown.length ||
        (kind === "maker" && agenda.items.some((i) => i.reason === "changes"))) && (
        <div className="flex flex-col gap-2 px-5 pb-5 sm:px-6">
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
        </div>
      )}
    </Card>
  );
}

const STAGE_COLOR: Record<Stage, string> = {
  draft: "bg-line-strong",
  review: "bg-amber",
  changes: "bg-red",
  approved: "bg-green",
  rejected: "bg-ink",
  other: "bg-line",
};

/** Where the advertisements stand: one stacked bar and a legend; each stage opens the filtered list. */
function PipelineCard({
  title,
  byStatus,
  testId,
}: {
  title: string;
  byStatus: Record<string, number>;
  testId: string;
}) {
  const { t } = useI18n();
  const stages = pipeline(byStatus);
  const total = stages.reduce((n, s) => n + s.n, 0);
  return (
    <Card className="flex flex-col gap-4" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold">{title}</h2>
        <span className="text-xs text-fg-muted tabular-nums">
          {t("work.home.pipelineTotal", { n: total })}
        </span>
      </div>
      {total === 0 ? (
        <p className="text-sm text-fg-muted">{t("work.home.pipelineEmpty")}</p>
      ) : (
        <>
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {stages
              .filter((s) => s.n > 0)
              .map((s) => (
                <span
                  key={s.stage}
                  className={cn(
                    "h-full first:rounded-s-full last:rounded-e-full",
                    STAGE_COLOR[s.stage],
                  )}
                  style={{ width: `${(s.n / total) * 100}%` }}
                />
              ))}
          </div>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1">
            {stages
              .filter((s) => s.n > 0 || s.stage !== "other")
              .map((s) => (
                <li key={s.stage}>
                  <Link
                    to="/promotions"
                    search={s.status ? { status: s.status } : {}}
                    className="flex items-center gap-2 rounded-md py-1 text-sm outline-none hover:text-green focus-visible:outline-2 focus-visible:outline-green"
                  >
                    <span
                      aria-hidden="true"
                      className={cn("size-2.5 shrink-0 rounded-full", STAGE_COLOR[s.stage])}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {t(`work.home.stage.${s.stage}` as TKey)}
                    </span>
                    <span className="font-semibold tabular-nums">{s.n}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </>
      )}
    </Card>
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

function Meter({ used, limit, label }: { used: number; limit: number | null; label: string }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-fg-muted">{label}</span>
        <span className="font-semibold tabular-nums" dir="ltr">
          {limit === null ? used : `${used} / ${limit}`}
        </span>
      </div>
      {limit !== null && (
        <span
          className="h-1.5 overflow-hidden rounded-full bg-sunken"
          role="meter"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
        >
          <span
            className={cn(
              "block h-full rounded-full",
              pct >= 100 ? "bg-red" : pct >= 80 ? "bg-amber" : "bg-green",
            )}
            style={{ width: `${Math.max(pct, used ? 3 : 0)}%` }}
          />
        </span>
      )}
    </div>
  );
}

/** The plan, its seats and this month's checks (owner and admin, who manage the subscription). */
function PlanSeatsCard({ orgId }: { orgId: string }) {
  const { t, lang, formatDate } = useI18n();
  const sub = useMySubscription(orgId);
  if (sub.isPending)
    return (
      <Card>
        <Skeleton className="h-28" />
      </Card>
    );
  if (!sub.data) return null;
  const { plan, subscription, entitlements, usage } = sub.data;
  const seatLimit = entitlements.seat_limit ?? entitlements.seats;
  const seatsUsed = entitlements.seats_used + (entitlements.seats_reserved ?? 0);
  return (
    <Card className="flex flex-col gap-4" data-testid="plan-seats">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-fg-muted">{t("work.home.plan")}</p>
          <p className="truncate font-bold">{lang === "ar" ? plan.name_ar : plan.name_en}</p>
          {subscription?.status === "trialing" && subscription.trial_ends_at && (
            <p className="text-xs text-amber-text">
              {t("work.home.trialEnds", { date: formatDate(subscription.trial_ends_at) })}
            </p>
          )}
        </div>
        <CreditCard aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
      </div>
      <Meter used={seatsUsed} limit={seatLimit} label={t("work.home.seats")} />
      {usage.analysis && (
        <Meter
          used={usage.analysis.used}
          limit={usage.analysis.limit}
          label={t("work.home.checksMonth")}
        />
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
        <Link to="/billing" className="text-green hover:underline">
          {t("work.home.managePlan")}
        </Link>
        <Link to="/org/$id" params={{ id: orgId }} className="text-green hover:underline">
          {t("work.home.manageTeam")}
        </Link>
      </div>
    </Card>
  );
}

/**
 * The role's own context beside the list. It never repeats the sidebar: managers and the auditor see where the ads
 * stand and who holds the open cases (owner and admin also the plan and seats); reviewers and legal see the
 * organisation's latest ads; creators and partners where their own ads stand and the latest decisions on them.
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

  if (kind === "maker") {
    const own: Record<string, number> = {};
    for (const r of rows)
      if (r.owner_id === me) own[r.review_status] = (own[r.review_status] ?? 0) + 1;
    return (
      <>
        <PipelineCard title={t("work.home.pipelineMine")} byStatus={own} testId="my-pipeline" />
        <AdList
          title={t("work.home.decisions")}
          rows={recentDecisions(rows, me)}
          testId="recent-decisions"
        />
      </>
    );
  }
  if (kind === "reviewer" || kind === "legal")
    return <AdList title={t("work.home.latest")} rows={rows.slice(0, 5)} testId="latest-ads" />;
  if (!OVERVIEW_ROLES.includes(role)) return null;

  const workload = overview.data?.workload.filter((w) => w.open > 0) ?? [];
  const most = Math.max(1, ...workload.map((w) => w.open));
  return (
    <>
      {overview.isPending ? (
        <Card>
          <Skeleton className="h-28" />
        </Card>
      ) : overview.data ? (
        <PipelineCard
          title={t("work.home.pipeline")}
          byStatus={overview.data.by_status}
          testId="org-pipeline"
        />
      ) : null}
      <Card className="flex flex-col gap-3" data-testid="team-workload">
        <h2 className="text-sm font-bold">{t("work.home.workload")}</h2>
        {overview.isPending ? (
          <Skeleton className="h-20" />
        ) : workload.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("work.home.workloadEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-2.5 text-sm">
            {workload.slice(0, 6).map((w) => (
              <li key={w.user_id} className="flex flex-col gap-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">
                    {w.name ?? "—"}{" "}
                    <span className="text-fg-muted">· {t(`org.roles.${w.role}` as TKey)}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{w.open}</span>
                </span>
                <span className="h-1 overflow-hidden rounded-full bg-sunken" aria-hidden="true">
                  <span
                    className="block h-full rounded-full bg-ink/70"
                    style={{ width: `${(w.open / most) * 100}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {(role === "owner" || role === "admin") && picker.orgId && (
        <PlanSeatsCard orgId={picker.orgId} />
      )}
    </>
  );
}
