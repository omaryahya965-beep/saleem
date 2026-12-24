// QA-PERF: starts a screen's data while the reader is still on the way to it. The production database is
// far away (200–350 ms per round trip), so what matters is how many round trips wait for each other: route loaders call warm() on hover,
// focus or touch (router `defaultPreload: "intent"`) and on navigation, and it fills the SAME cache entries, with the
// SAME functions, the screens read. It never blocks a navigation, never throws, and adds no request of its own: a query
// that is fresh or already in flight is joined.
import type { QueryClient } from "@tanstack/react-query";
import {
  activeWorkspace,
  PERSONAL,
  resolveWorkspace,
  roleHint,
} from "@/features/libraries/workspace";
import { getSession } from "./auth";
import {
  fetchMyMemberships,
  fetchMyOrgs,
  fetchOrg,
  fetchOrgCampaigns,
  fetchUsage,
} from "./features";
import { fetchBillingHistory, fetchMySubscription, fetchPlanCatalog, billingKey } from "./billing";
import { fetchClaims, fetchDisclaimers, lk } from "./libraries";
import { fetchPersonalAllowances, fetchPersonalWorkspace } from "./personal";
import {
  fetchOrgSettings,
  getPromotion,
  listProducts,
  listPromotions,
  pk,
  type PromotionBundle,
  type PromotionListItem,
} from "./promotions";
import { AUDIT_ROLES, fetchAudit, fetchQueue, fetchResponses, rk } from "./review";
import { flagOn, lastThirtyDays, metricsQuery } from "./flows";
import { fetchReportCached, qk, REFERENCE_STALE } from "./hooks";
import { fetchProfile, fetchRulebook } from "./data";
import {
  fetchPacks,
  fetchSectorAuthorities,
  fetchSources,
  sectorAuthoritiesKey,
  SECTOR_AUTHORITIES_STALE,
} from "./rules";
import { fetchWorkload, fetchWorkspaceOverview, OVERVIEW_ROLES, workloadKey } from "./workload";
import { listDrafts } from "./studio";
import { fetchIsAdmin } from "./roles";

type Org = Awaited<ReturnType<typeof fetchMyOrgs>>[number];

/** The version a promotion page opens on, when a list this user has already loaded knows it. */
function knownVersion(qc: QueryClient, id: string) {
  const lists = [
    ...qc.getQueriesData<PromotionListItem[]>({ queryKey: ["promotions"] }),
    ...qc.getQueriesData<PromotionListItem[]>({ queryKey: ["personal", "promotions"] }),
  ];
  for (const [, rows] of lists) {
    const hit = Array.isArray(rows) ? rows.find((p) => p.id === id) : undefined;
    if (hit?.current) return hit.current;
  }
  return null;
}

/** The report, status and answers of an analysed version, together (they used to run one after another). */
function warmReport(qc: QueryClient, v: { id: string; status: string }) {
  void qc.prefetchQuery({
    queryKey: qk.report(v.id),
    queryFn: () => fetchReportCached(qc, v.id),
    staleTime: 60_000,
  });
  void qc.prefetchQuery({ queryKey: rk.responses(v.id), queryFn: () => fetchResponses(v.id) });
}

function warmPromotion(qc: QueryClient, id: string, versionNo: number | undefined, hover: boolean) {
  const bundle = qc.fetchQuery({
    queryKey: pk.promotion(id),
    queryFn: () => getPromotion(id),
    staleTime: 30_000,
  });
  // Pointing at a row costs one advertisement's header, not its whole report.
  if (hover) return void bundle.catch(() => {});
  const known = versionNo === undefined ? knownVersion(qc, id) : null;
  if (known?.status === "done") warmReport(qc, known);
  void bundle.then(
    (b: PromotionBundle) => {
      const v =
        versionNo === undefined
          ? b.versions.at(-1)
          : b.versions.find((x) => x.version_no === versionNo);
      if (v?.status === "done") warmReport(qc, v);
    },
    () => {},
  );
}

export async function warm(
  qc: QueryClient,
  pathname: string,
  search: Record<string, unknown>,
  hover: boolean,
): Promise<void> {
  const get = <T>(queryKey: readonly unknown[], queryFn: () => Promise<T>, staleTime?: number) => {
    // An endpoint that just failed is left to the screen that needs it (it shows the error and the retry button):
    // otherwise every hover and every preloaded section would ask it again.
    const last = qc.getQueryState(queryKey);
    if (last?.status === "error" && Date.now() - last.errorUpdatedAt < 60_000) return;
    void qc.prefetchQuery({ queryKey, queryFn, ...(staleTime === undefined ? {} : { staleTime }) });
  };

  const [, section = "", id] = pathname.split("/");
  // The rulebook is public: a visitor who is not signed in gets the same head start.
  if (section === "rules") {
    get(qk.rulebook, fetchRulebook, REFERENCE_STALE);
    get(["sources"], fetchSources, REFERENCE_STALE);
    get(["rule-packs"], fetchPacks, REFERENCE_STALE);
  }
  const user = (await getSession())?.user;
  if (!user) return;

  // The shell's own data, needed by every screen.
  get(["orgs"], fetchMyOrgs);
  get(["my-memberships", user.id], fetchMyMemberships);
  get(["personal-workspace", user.id], fetchPersonalWorkspace);
  get(["is-admin", user.id], () => fetchIsAdmin(user.id), 5 * 60_000);

  if (section === "promotions" && id) {
    warmPromotion(qc, id, typeof search["v"] === "number" ? search["v"] : undefined, hover);
    return;
  }
  // The active workspace: exact when the memberships are cached, else the one remembered by this browser. A remembered
  // workspace the user is not a member of only yields empty answers (RLS), under that workspace's own keys.
  const orgs = qc.getQueryData<Org[]>(["orgs"]);
  const mine = qc.getQueryData<Awaited<ReturnType<typeof fetchMyMemberships>>>([
    "my-memberships",
    user.id,
  ]);
  const personalWs = qc.getQueryData<unknown>(["personal-workspace", user.id]);
  const stored = activeWorkspace();
  const exact =
    orgs && mine && personalWs !== undefined
      ? resolveWorkspace({ orgs, mine, hasPersonal: Boolean(personalWs), stored, userId: user.id })
      : null;
  const org = exact ? exact.orgId : stored === PERSONAL ? "" : stored;
  const personal = exact ? !exact.orgId : stored === PERSONAL;

  if (personal) {
    if (section === "dashboard" || section === "promotions")
      get(["personal", "promotions"], () => listPromotions({ personal: true }));
    if (section === "dashboard") {
      get(["personal", "studio-drafts"], listDrafts);
      get(["personal", "allowances"], fetchPersonalAllowances);
      get(["usage", user.id], fetchUsage);
    }
    if (section === "dashboard" || section === "billing")
      get([...billingKey(null), "subscription"], () => fetchMySubscription(null));
  }
  if (section === "promotions" && !personal) get(pk.promotions({}), () => listPromotions({}));
  if (section === "queue") get(rk.queue, fetchQueue);
  if (section === "billing") {
    get(["plan-catalog"], fetchPlanCatalog, 30 * 60_000);
    // The server gives the invoices to those who manage the plan, and refuses the others.
    const plan = qc.getQueryData<{ can_manage?: boolean }>([...billingKey(org), "subscription"]);
    const manages = plan ? plan.can_manage : ["owner", "admin"].includes(exact?.role ?? "");
    if (personal || (org && manages))
      get([...billingKey(org || null), "history"], () => fetchBillingHistory(org || null));
  }
  if (section === "settings") get(["profile", user.id], () => fetchProfile(user.id));
  if (!org) return;
  get(pk.orgSettings(org), () => fetchOrgSettings(org));
  if (section === "rules") {
    const sector = qc.getQueryData<Awaited<ReturnType<typeof fetchOrgSettings>>>(
      pk.orgSettings(org),
    )?.sector;
    if (sector)
      get(
        sectorAuthoritiesKey(sector),
        () => fetchSectorAuthorities(sector),
        SECTOR_AUTHORITIES_STALE,
      );
  }
  if (section === "dashboard") {
    const role = exact?.role ?? roleHint();
    if (role !== "external_reviewer") get(workloadKey(org, user.id), () => fetchWorkload(org));
    if (role && OVERVIEW_ROLES.includes(role))
      get(["workspace-overview", org], () => fetchWorkspaceOverview(org));
    if (role === "owner" || role === "admin")
      get([...billingKey(org), "subscription"], () => fetchMySubscription(org));
  }
  if (section === "claims") get(lk.claims(org), () => fetchClaims(org));
  if (section === "disclaimers") get(lk.disclaimers(org), () => fetchDisclaimers(org));
  if (section === "products" || section === "new") get(pk.products(org), () => listProducts(org));
  if (section === "new") get(["org", org, "campaigns"], () => fetchOrgCampaigns(org));
  if (section === "org" && id === org) get(["org", org], () => fetchOrg(org));
  if (section === "audit" && exact?.role && AUDIT_ROLES.includes(exact.role))
    get(["audit", org, "", "", ""], () =>
      fetchAudit({ orgId: org, eventType: "", from: "", to: "" }),
    );
  // The numbers exist only where the workspace has switched them on.
  if (section === "analytics" && ["owner", "admin", "reviewer"].includes(exact?.role ?? "")) {
    const settings = qc.getQueryData<Awaited<ReturnType<typeof fetchOrgSettings>>>(
      pk.orgSettings(org),
    );
    const { from, to } = lastThirtyDays();
    const metrics = metricsQuery(org, from, to, {});
    if (flagOn(settings?.features, "analytics")) get(metrics.queryKey, metrics.queryFn);
  }
  if (section === "billing")
    get([...billingKey(org), "subscription"], () => fetchMySubscription(org));
}
