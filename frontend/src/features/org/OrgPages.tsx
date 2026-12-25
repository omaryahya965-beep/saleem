import { Link, useNavigate } from "@tanstack/react-router";
import { ApiErrorState } from "@/components/feedback/ApiErrorState";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Megaphone,
  Plus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Dialog,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Page,
  PageHeader,
  Select,
  Skeleton,
  StatusChip,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from "@/components/ui";
import { statusOf } from "@/features/submissions/DashboardPage";
import { useUsage } from "@/features/settings/UsageMeter";
import { useI18n } from "@/i18n";
import { useAuth } from "@/lib/api/auth";
import { PartnerOrgs } from "./PartnerOrgs";
import { PartnersCard } from "@/features/enterprise/PartnersCard";
import { CampaignProgress, useWorkspaceOverview } from "./WorkspaceOverview";
import {
  acceptInvite,
  createCampaign,
  createInvite,
  createOrg,
  errorCode,
  fetchMyMemberships,
  fetchMyOrgs,
  fetchOrg,
  removeMember,
  revokeInvite,
  setMemberRole,
  type OrgRole,
} from "@/lib/api/features";
import { useOrgSettings } from "@/lib/api/promotions";
import { cn } from "@/lib/utils";
import {
  billingErrorCode,
  billingErrorMessage,
  billingKey,
  useMySubscription,
} from "@/lib/api/billing";
import { getEnabledRoles } from "@/lib/roleConfig";
import { ORG_ROLES } from "@/lib/permissions";

const ROLES: OrgRole[] = [...ORG_ROLES];

function useOrg(id: string) {
  return useQuery({ queryKey: ["org", id], queryFn: () => fetchOrg(id) });
}

function Stats({ subs }: { subs: { status: string; overall_status: string | null }[] }) {
  const { t } = useI18n();
  const done = subs.filter((s) => s.status === "done");
  const counts = {
    needs_fixes: done.filter((s) => s.overall_status === "needs_fixes").length,
    review: done.filter((s) => s.overall_status === "review").length,
    ready: done.filter((s) => s.overall_status === "ready").length,
  };
  const rate = done.length ? Math.round((counts.ready / done.length) * 100) : null;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Card className="flex flex-col gap-1">
        <span className="text-sm text-fg-muted">{t("org.readyRate")}</span>
        <span className="tabular text-3xl font-bold">{rate === null ? "—" : `${rate}%`}</span>
      </Card>
      {(["needs_fixes", "review", "ready"] as const).map((k) => (
        <Card key={k} className="flex flex-col gap-1">
          <StatusChip
            size="sm"
            tone={k === "ready" ? "ready" : k === "review" ? "warning" : "violation"}
            className="self-start"
          >
            {t(`status.${k}`)}
          </StatusChip>
          <span className="tabular text-3xl font-bold">{counts[k]}</span>
        </Card>
      ))}
    </div>
  );
}

function SubmissionList({
  subs,
  names,
}: {
  subs: {
    id: string;
    title: string | null;
    platform: string;
    status: string;
    overall_status: string | null;
    attempts: number;
    heartbeat_at: string | null;
    created_at: string;
    user_id: string | null;
  }[];
  names: Map<string, string>;
}) {
  const { t, formatDate } = useI18n();
  if (!subs.length)
    return (
      <EmptyState icon={<Megaphone />} title={t("org.noChecks")} body={t("org.noChecksBody")} />
    );
  return (
    <Card padded={false}>
      <ul className="divide-y divide-border">
        {subs.map((s) => {
          const st = statusOf(s);
          return (
            <li key={s.id}>
              <Link
                to="/checks/$id"
                params={{ id: s.id }}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-sunken"
              >
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate font-medium">
                    {s.title || t("dashboard.untitled")}
                  </span>
                  <span className="text-sm text-fg-muted">
                    {names.get(s.user_id ?? "") ?? "—"} · {t(`platforms.${s.platform}` as never)} ·{" "}
                    {formatDate(s.created_at)}
                  </span>
                </span>
                <StatusChip tone={st.tone} size="sm">
                  {t(st.key)}
                </StatusChip>
                <ChevronLeft aria-hidden="true" className="size-5 text-fg-muted ltr:rotate-180" />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** /org — my workspaces; create one (agency plan). */
export function OrgsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const usage = useUsage();
  const orgs = useQuery({ queryKey: ["orgs"], queryFn: fetchMyOrgs });
  const { user } = useAuth();
  const memberships = useQuery({
    queryKey: ["my-memberships", user?.id],
    queryFn: fetchMyMemberships,
    enabled: Boolean(user),
  });
  const memberOrgIds = (orgs.data ?? []).map((o) => o.id);
  const externalOrgs = (memberships.data ?? []).some(
    (m) =>
      (m.role === "external_uploader" || m.role === "external_reviewer") &&
      !memberOrgIds.includes(m.org_id),
  );
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: () => createOrg(name),
    onSuccess: (id) => {
      void qc.invalidateQueries({ queryKey: ["orgs"] });
      void navigate({ to: "/org/$id", params: { id } });
    },
    onError: (e) => toast.error(t(`quota.${errorCode(e)}` as never)),
  });
  return (
    <Page className="flex flex-col gap-6">
      <PageHeader title={t("org.title")} description={t("org.subtitle")} />
      {orgs.isError ? (
        <ErrorState
          title={t("org.loadError")}
          retryLabel={t("common.retry")}
          onRetry={() => void orgs.refetch()}
        />
      ) : orgs.isPending ? (
        <Skeleton className="h-24 w-full rounded-lg" />
      ) : orgs.data.length === 0 ? (
        externalOrgs ? null : (
          <EmptyState icon={<Building2 />} title={t("org.emptyTitle")} body={t("org.emptyBody")} />
        )
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {orgs.data.map((o) => (
            <Link
              key={o.id}
              to="/org/$id"
              params={{ id: o.id }}
              className="rounded-lg border border-border bg-surface p-5 hover:border-border-strong"
            >
              <p className="text-lg font-bold">{o.name}</p>
              <p className="mt-1 flex items-center gap-2 text-sm text-fg-muted">
                <Users aria-hidden="true" className="size-4" />
                {t("org.membersCount", { n: o.org_members.length })}
              </p>
            </Link>
          ))}
        </div>
      )}
      <PartnerOrgs memberOrgIds={memberOrgIds} />
      <Card className="flex flex-col gap-4">
        <CardTitle>{t("org.createTitle")}</CardTitle>
        {usage.data && !usage.data.orgs_allowed ? (
          <p className="text-fg-muted">{t("org.planRequired")}</p>
        ) : (
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              if (name.trim().length >= 2) create.mutate();
            }}
          >
            <Field label={t("org.name")} className="flex-1">
              <Input value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
            </Field>
            <Button type="submit" icon={<Plus />} loading={create.isPending} className="sm:mb-0.5">
              {t("org.create")}
            </Button>
          </form>
        )}
      </Card>
    </Page>
  );
}

/**
 * /org/$id — the team (D249 business shell). One job: who is in the organisation and with which role. The header
 * carries the single primary action (invite, for owner and admin), a seats card shows the plan's seats from
 * my_subscription (internal members and open invitations take a seat; partners never do) and disables inviting when
 * the plan is full; tabs hold members, invitations, partners and campaigns. The old overview tab (now the home), the
 * pre-v2 checks list and the settings tab (now «إعدادات المؤسسة») moved out.
 */
export function OrgPage({ id }: { id: string }) {
  const { t, formatDate } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useOrg(id);
  const settings = useOrgSettings(id);
  const enabledRoles = getEnabledRoles(
    (settings.data?.features as Record<string, unknown> | null) ?? null,
    q.data?.members,
  );
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrgRole>("creator");
  const [lastLink, setLastLink] = useState<string | null>(null);
  const [campOpen, setCampOpen] = useState(false);
  const [camp, setCamp] = useState({ name: "", brand: "", starts_on: "", ends_on: "" });
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<OrgRole | "">("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["org", id] });
  const onErr = (e: unknown) => toast.error(t(`quota.${errorCode(e)}` as never));
  // D247: internal members and open internal invitations take a seat of the plan (partners never do).
  const subscription = useMySubscription(id);
  const refreshSeats = () => qc.invalidateQueries({ queryKey: billingKey(id) });

  const invite = useMutation({
    mutationFn: () => createInvite(id, inviteEmail, inviteRole),
    onSuccess: (token) => {
      setLastLink(`${window.location.origin}/invite/${token}`);
      setInviteEmail("");
      void refresh();
      void refreshSeats();
    },
    onError: (e: unknown) =>
      ["seat_limit", "seats_over_limit"].includes(billingErrorCode(e))
        ? toast.error(billingErrorMessage(e, t))
        : onErr(e),
  });
  const addCampaign = useMutation({
    mutationFn: () =>
      createCampaign({
        org_id: id,
        name: camp.name,
        brand: camp.brand || null,
        starts_on: camp.starts_on || null,
        ends_on: camp.ends_on || null,
        created_by: user!.id,
      }),
    onSuccess: () => {
      setCamp({ name: "", brand: "", starts_on: "", ends_on: "" });
      setCampOpen(false);
      void refresh();
    },
    onError: onErr,
  });
  const roleMut = useMutation({
    mutationFn: (v: { user: string; role: OrgRole }) => setMemberRole(id, v.user, v.role),
    onSuccess: () => void refresh(),
    onError: onErr,
  });
  const removeMut = useMutation({
    mutationFn: (u: string) => removeMember(id, u),
    onSuccess: () => {
      void refresh();
      void refreshSeats();
    },
    onError: onErr,
  });
  const revokeMut = useMutation({
    mutationFn: (i: string) => revokeInvite(i),
    onSuccess: () => {
      void refresh();
      void refreshSeats();
    },
    onError: onErr,
  });

  if (q.isPending)
    return (
      <Page>
        <Skeleton className="h-48 w-full rounded-lg" />
      </Page>
    );
  if (q.isError)
    return (
      <Page narrow>
        <ApiErrorState
          page
          title={t("org.loadError")}
          error={q.error}
          onRetry={() => void q.refetch()}
        />
      </Page>
    );
  const { org, members, invites, campaigns, submissions } = q.data;
  const myRole = members.find((m) => m.user_id === user?.id)?.role;
  const manager = myRole === "owner" || myRole === "admin";
  const overviewAllowed = ["owner", "admin", "compliance_lead", "viewer"].includes(myRole ?? "");
  const ent = subscription.data?.entitlements;
  const seats = (() => {
    const used = (ent?.seats_used ?? 0) + (ent?.seats_reserved ?? 0);
    const limit = ent ? (ent.seat_limit !== undefined ? ent.seat_limit : ent.seats) : null;
    const full = limit !== null && used >= limit;
    // Only an internal role needs a seat; the server enforces the same rule (code:seat_limit).
    const blocks = (r: OrgRole) => full && r !== "external_uploader" && r !== "external_reviewer";
    return { used, limit, full, blocks };
  })();
  const inviteRoles = ROLES.filter((r) => r !== "owner" && enabledRoles.includes(r));
  const chosenRole = (inviteRoles as OrgRole[]).includes(inviteRole)
    ? inviteRole
    : ((inviteRoles[0] ?? "creator") as OrgRole);
  // When every seat is taken, only partner roles can still be invited.
  const partnerOnly = seats.full && inviteRoles.some((r) => !seats.blocks(r));
  const roleCounts = ROLES.map((r) => ({
    r,
    n: members.filter((m) => m.role === r).length,
  })).filter((x) => x.n > 0);
  const needle = query.trim().toLowerCase();
  const shown = members.filter(
    (m) =>
      (!roleFilter || m.role === roleFilter) &&
      (!needle ||
        (m.display_name ?? "").toLowerCase().includes(needle) ||
        (m.email ?? "").toLowerCase().includes(needle)),
  );

  return (
    <Page className="flex flex-col gap-6">
      <OverviewData orgId={id} enabled={overviewAllowed} />
      <PageHeader
        title={t("work.team.title")}
        description={
          <>
            <bdi>{org.name}</bdi>
            {myRole ? ` · ${t("org.yourRole", { role: t(`org.roles.${myRole}`) })}` : ""}
          </>
        }
        actions={
          manager ? (
            <Button
              icon={<UserPlus />}
              onClick={() => {
                setLastLink(null);
                setInviteOpen(true);
              }}
              disabled={seats.full && !partnerOnly}
              data-testid="invite-open"
            >
              {t("work.team.invite")}
            </Button>
          ) : undefined
        }
      />

      <Card
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8"
        data-testid="seat-usage"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold">
              {seats.limit !== null
                ? t("work.team.seats", { used: seats.used, limit: seats.limit })
                : t("work.team.seatsUnlimited", { used: seats.used })}
            </p>
            {seats.full && (
              <p className="text-sm text-amber-text">
                {t("work.team.full")}{" "}
                {manager && (
                  <Link to="/billing" className="font-medium text-green hover:underline">
                    {t("work.team.upgrade")}
                  </Link>
                )}
              </p>
            )}
          </div>
          {seats.limit !== null && (
            <span
              className="flex h-2 overflow-hidden rounded-full bg-sunken"
              role="meter"
              aria-label={t("work.team.seats", { used: seats.used, limit: seats.limit })}
              aria-valuemin={0}
              aria-valuemax={seats.limit}
              aria-valuenow={seats.used}
            >
              <span
                className={cn("h-full rounded-full", seats.full ? "bg-amber" : "bg-green")}
                style={{
                  width: `${Math.min(100, (seats.used / Math.max(1, seats.limit)) * 100)}%`,
                }}
              />
            </span>
          )}
          <p className="text-xs text-fg-muted">{t("work.team.seatsNote")}</p>
        </div>
        <ul
          className="flex flex-wrap gap-1.5 sm:max-w-[45%] sm:justify-end"
          aria-label={t("work.team.byRole")}
        >
          {roleCounts.map(({ r, n }) => (
            <li key={r}>
              <button
                type="button"
                aria-pressed={roleFilter === r}
                onClick={() => setRoleFilter(roleFilter === r ? "" : r)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-green",
                  roleFilter === r
                    ? "border-ink bg-ink text-white"
                    : "border-border bg-surface hover:bg-sunken",
                )}
              >
                {t(`org.roles.${r}`)}
                <span className="font-semibold tabular-nums">{n}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Tabs defaultValue="members">
        <TabsList label={t("org.sections")}>
          <TabsTrigger value="members" count={members.length}>
            {t("org.members")}
          </TabsTrigger>
          {manager && (
            <TabsTrigger value="invites" count={invites.length}>
              {t("org.invites")}
            </TabsTrigger>
          )}
          {manager && <TabsTrigger value="partners">{t("team.partnersTab")}</TabsTrigger>}
          <TabsTrigger value="campaigns" count={campaigns.length}>
            {t("org.campaigns")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="members" className="flex flex-col gap-3 pt-5">
          {members.length > 6 && (
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("work.team.search")}
              aria-label={t("work.team.search")}
              className="sm:max-w-xs"
            />
          )}
          <Card padded={false}>
            {shown.length === 0 ? (
              <p className="px-5 py-6 text-sm text-fg-muted">{t("work.team.noMatch")}</p>
            ) : (
              <ul className="divide-y divide-border" data-testid="member-list">
                {shown.map((m) => {
                  const display = m.display_name || m.email || "—";
                  const editable =
                    manager && m.user_id !== user?.id && (m.role !== "owner" || myRole === "owner");
                  return (
                    <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      <span
                        aria-hidden="true"
                        className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-sm font-bold text-ink uppercase"
                      >
                        {display.trim()[0]}
                      </span>
                      {/* QA3-6: a 12rem basis makes the role controls wrap below on phones instead of crushing the name. */}
                      <span className="min-w-0 flex-1 basis-48">
                        <span className="flex items-center gap-2 font-semibold">
                          <bdi className="truncate">{m.display_name || "—"}</bdi>
                          {m.user_id === user?.id && (
                            <Badge variant="outline">{t("work.team.you")}</Badge>
                          )}
                          {(m as { access_status?: string }).access_status === "pending" && (
                            <Badge variant="outline">{t("team.pending")}</Badge>
                          )}
                        </span>
                        <span
                          dir="ltr"
                          className="block truncate text-sm text-fg-muted rtl:text-end"
                        >
                          {m.email}
                        </span>
                      </span>
                      {editable ? (
                        <span className="flex items-center gap-1">
                          <label className="sr-only" htmlFor={`role-${m.user_id}`}>
                            {t("org.role")}
                          </label>
                          <Select
                            id={`role-${m.user_id}`}
                            value={m.role}
                            onChange={(e) =>
                              roleMut.mutate({ user: m.user_id, role: e.target.value as OrgRole })
                            }
                            className="h-10 w-44"
                          >
                            {ROLES.filter(
                              (r) =>
                                (r !== "owner" || myRole === "owner") &&
                                (enabledRoles.includes(r) || r === m.role),
                            ).map((r) => (
                              <option key={r} value={r}>
                                {t(`org.roles.${r}`)}
                                {!enabledRoles.includes(r) ? ` (${t("work.team.roleOff")})` : ""}
                              </option>
                            ))}
                          </Select>
                          <IconButton
                            label={t("org.remove")}
                            variant="ghost"
                            onClick={() => {
                              if (window.confirm(t("work.team.removeConfirm", { name: display })))
                                removeMut.mutate(m.user_id);
                            }}
                          >
                            <X />
                          </IconButton>
                        </span>
                      ) : (
                        <Badge>{t(`org.roles.${m.role}`)}</Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-fg-muted">
            <p>{t("org.rolesHelp")}</p>
            <Link to="/roles" className="font-medium text-green hover:underline">
              {t("rolesConfig.title")}
            </Link>
          </div>
        </TabsContent>

        {manager && (
          <TabsContent value="invites" className="flex flex-col gap-4 pt-5">
            {invites.length === 0 ? (
              <EmptyState
                icon={<UserPlus />}
                title={t("work.team.noInvites")}
                body={t("work.team.noInvitesBody")}
              />
            ) : (
              <Card padded={false}>
                <ul className="divide-y divide-border">
                  {invites.map((i) => (
                    <li
                      key={i.id}
                      className="flex flex-wrap items-center gap-3 px-5 py-3.5 text-sm"
                    >
                      <span dir="ltr" className="min-w-0 flex-1 truncate font-medium rtl:text-end">
                        {i.email}
                      </span>
                      <Badge>{t(`org.roles.${i.role}`)}</Badge>
                      <span className="text-fg-muted">
                        {t("org.expires", { date: formatDate(i.expires_at) })}
                      </span>
                      <Button size="sm" variant="ghost" onClick={() => revokeMut.mutate(i.id)}>
                        {t("org.revoke")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </TabsContent>
        )}
        {manager && (
          <TabsContent value="partners" className="flex flex-col gap-4 pt-5">
            <PartnersCard orgId={id} />
          </TabsContent>
        )}

        <TabsContent value="campaigns" className="flex flex-col gap-4 pt-5">
          {manager && (
            <div>
              <Button
                variant="secondary"
                icon={<Plus />}
                aria-expanded={campOpen}
                onClick={() => setCampOpen((v) => !v)}
              >
                {t("org.newCampaign")}
              </Button>
            </div>
          )}
          {manager && campOpen && (
            <Card className="flex flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("org.campaignName")}>
                  <Input
                    value={camp.name}
                    onChange={(e) => setCamp({ ...camp, name: e.target.value })}
                    dir="auto"
                  />
                </Field>
                <Field label={t("org.brand")} optional optionalLabel={t("common.optional")}>
                  <Input
                    value={camp.brand}
                    onChange={(e) => setCamp({ ...camp, brand: e.target.value })}
                    dir="auto"
                  />
                </Field>
                <Field label={t("org.startsOn")} optional optionalLabel={t("common.optional")}>
                  <Input
                    type="date"
                    value={camp.starts_on}
                    onChange={(e) => setCamp({ ...camp, starts_on: e.target.value })}
                  />
                </Field>
                <Field label={t("org.endsOn")} optional optionalLabel={t("common.optional")}>
                  <Input
                    type="date"
                    value={camp.ends_on}
                    onChange={(e) => setCamp({ ...camp, ends_on: e.target.value })}
                  />
                </Field>
              </div>
              <div>
                <Button
                  icon={<Plus />}
                  disabled={camp.name.trim().length < 2}
                  loading={addCampaign.isPending}
                  onClick={() => addCampaign.mutate()}
                >
                  {t("org.addCampaign")}
                </Button>
              </div>
            </Card>
          )}
          {campaigns.length === 0 ? (
            <EmptyState icon={<Megaphone />} title={t("org.noCampaigns")} />
          ) : (
            <Card padded={false}>
              <ul className="divide-y divide-border">
                {campaigns.map((c) => {
                  const cs = submissions.filter((s) => s.campaign_id === c.id);
                  const flagged = cs.filter((s) => s.overall_status === "needs_fixes").length;
                  return (
                    <li key={c.id}>
                      <Link
                        to="/org/$id/campaigns/$cid"
                        params={{ id, cid: c.id }}
                        className="flex items-center gap-4 px-5 py-3.5 hover:bg-sunken"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{c.name}</span>
                          <span className="text-sm text-fg-muted">
                            {[
                              c.brand,
                              c.starts_on && formatDate(c.starts_on),
                              c.ends_on && formatDate(c.ends_on),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          <CampaignRow orgId={id} cid={c.id} enabled={overviewAllowed} />
                        </span>
                        {flagged > 0 && (
                          <StatusChip tone="violation" size="sm">
                            {t("archive.flaggedShort", { n: flagged })}
                          </StatusChip>
                        )}
                        <ChevronLeft
                          aria-hidden="true"
                          className="size-5 text-fg-muted ltr:rotate-180"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {manager && (
        <Dialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          title={t("org.inviteTitle")}
          description={t("work.team.inviteBody")}
        >
          {lastLink ? (
            <div className="flex flex-col gap-3 text-sm" data-testid="invite-created">
              <p className="flex items-center gap-2 font-medium text-green">
                <CheckCircle2 aria-hidden="true" className="size-5" />
                {t("org.inviteCreated")}
              </p>
              <div className="flex items-center gap-2">
                <code
                  dir="ltr"
                  className="min-w-0 flex-1 truncate rounded-sm bg-sunken px-2 py-2 font-mono text-xs"
                >
                  {lastLink}
                </code>
                <IconButton
                  label={t("common.copy")}
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(lastLink)
                      .then(() => toast.success(t("common.copied")))
                  }
                >
                  <Copy />
                </IconButton>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="secondary" onClick={() => setLastLink(null)}>
                  {t("work.team.inviteAnother")}
                </Button>
                <Button variant="ghost" onClick={() => setInviteOpen(false)}>
                  {t("common.close")}
                </Button>
              </div>
            </div>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail)) invite.mutate();
              }}
            >
              <Field label={t("auth.email")}>
                <Input
                  type="email"
                  dir="ltr"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="rtl:text-end"
                  autoFocus
                />
              </Field>
              <Field label={t("org.role")} hint={t(`rolesPage.desc.${chosenRole}`)}>
                <Select
                  value={chosenRole}
                  onChange={(e) => setInviteRole(e.target.value as OrgRole)}
                >
                  {inviteRoles.map((r) => (
                    <option key={r} value={r} disabled={seats.blocks(r)}>
                      {t(`org.roles.${r}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              {seats.limit !== null && (
                <p className={cn("text-sm", seats.full ? "text-amber-text" : "text-fg-muted")}>
                  {seats.full
                    ? t("work.team.fullPartners")
                    : t("work.team.seatsLeft", { n: Math.max(0, seats.limit - seats.used) })}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  icon={<UserPlus />}
                  loading={invite.isPending}
                  disabled={seats.blocks(chosenRole)}
                  data-testid="invite-submit"
                >
                  {t("org.invite")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setInviteOpen(false)}>
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </Page>
  );
}

/** /org/$id/campaigns/$cid — campaign compliance view. */
export function CampaignPage({ id, cid }: { id: string; cid: string }) {
  const { t, formatDate } = useI18n();
  const q = useOrg(id);
  if (q.isPending)
    return (
      <Page>
        <Skeleton className="h-48 w-full rounded-lg" />
      </Page>
    );
  if (q.isError)
    return (
      <Page narrow>
        <ErrorState
          page
          title={t("org.loadError")}
          retryLabel={t("common.retry")}
          onRetry={() => void q.refetch()}
        />
      </Page>
    );
  const c = q.data.campaigns.find((x) => x.id === cid);
  if (!c)
    return (
      <Page narrow>
        <EmptyState page icon={<Megaphone />} title={t("errors.notFoundTitle")} />
      </Page>
    );
  const subs = q.data.submissions.filter((s) => s.campaign_id === cid);
  const names = new Map(q.data.members.map((m) => [m.user_id, m.display_name || m.email || "—"]));
  return (
    <Page className="flex flex-col gap-6">
      <PageHeader
        eyebrow={<span className="text-sm text-fg-muted">{q.data.org.name}</span>}
        title={c.name}
        description={[
          c.brand,
          c.starts_on &&
            `${formatDate(c.starts_on)}${c.ends_on ? ` – ${formatDate(c.ends_on)}` : ""}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <Button asChild>
            <Link to="/new" search={{ org: id, campaign: cid }}>
              <Plus aria-hidden="true" />
              {t("nav.newCheck")}
            </Link>
          </Button>
        }
      />
      <Stats subs={subs} />
      <SubmissionList subs={subs} names={names} />
    </Page>
  );
}

/** /invite/$token — accept an organization invite (signed in, matching email). */
export function InvitePage({ token }: { token: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const accept = useMutation({
    mutationFn: () => acceptInvite(token),
    onSuccess: (orgId) => {
      void qc.invalidateQueries({ queryKey: ["orgs"] });
      toast.success(t("org.joined"));
      void navigate({ to: "/org/$id", params: { id: orgId } });
    },
  });
  const code = accept.isError ? errorCode(accept.error) : null;
  return (
    <Page narrow>
      <Card className="flex flex-col items-start gap-4 sm:p-8">
        <Building2 aria-hidden="true" className="size-8 text-green" />
        <h1 className="text-2xl font-bold">{t("org.inviteHeading")}</h1>
        <p className="text-fg-muted">{t("org.inviteBody")}</p>
        {code && (
          <p role="alert" className="rounded-md bg-red-bg px-4 py-3 text-sm text-red">
            {t(`quota.${code}` as never)}
          </p>
        )}
        <Button loading={accept.isPending} onClick={() => accept.mutate()}>
          {t("org.acceptInvite")}
        </Button>
      </Card>
    </Page>
  );
}

/** Prefetches the overview (shared by the Overview and Campaigns tabs). */
function OverviewData({ orgId, enabled }: { orgId: string; enabled: boolean }) {
  useWorkspaceOverview(orgId, enabled);
  return null;
}
function CampaignRow({ orgId, cid, enabled }: { orgId: string; cid: string; enabled: boolean }) {
  const o = useWorkspaceOverview(orgId, enabled);
  const c = o.data?.campaigns.find((x) => x.id === cid);
  return c ? <CampaignProgress c={c} /> : null;
}
