// The application navigation, derived from the permission matrix (lib/permissions.ts) — not a second permission
// system. Visibility only: every action is still enforced by the server (RLS, RPCs, org_can).
import { can, type OrgRole } from "@/lib/permissions";

export type NavKey =
  | "dashboard"
  | "promotions"
  | "new"
  | "queue"
  | "archive"
  | "rules"
  | "companyRules"
  | "claims"
  | "disclaimers"
  | "products"
  | "team"
  | "roles"
  | "features"
  | "analytics"
  | "audit"
  | "ask"
  | "studio"
  | "settings"
  | "billing"
  | "adminMetrics"
  | "adminRules"
  | "adminEval"
  | "adminCalibration";

export interface NavEntry {
  key: NavKey;
  to: string;
  /** Path prefixes that mark the entry active. */
  match: string[];
  /** i18n key overriding appNav.item.<key> (plain wording per workspace, FE redesign). */
  labelKey?: string;
}
export interface NavGroup {
  key:
    | "work"
    | "compliance"
    | "tracking"
    | "organization"
    | "platform"
    | "personal"
    | "personalAccount";
  items: NavEntry[];
  /** i18n key of the group heading (defaults to appNav.group.<key>). */
  labelKey?: string;
  /**
   * Progressive disclosure: a secondary group can be folded in the sidebar. `open` is its default for this role (the
   * group that is the role's own job starts open); the sidebar remembers the user's choice and always opens the group
   * holding the current page.
   */
  collapsible?: boolean;
  open?: boolean;
  /** The group's entries need no heading (the daily work at the top of the list). */
  bare?: boolean;
  /** Rendered at the foot of the sidebar instead of in the list (the personal plan card and settings). */
  footer?: boolean;
}

export interface NavInput {
  /** Role in the active organisation; null for a personal account (no organisation). */
  role: OrgRole | null;
  orgId: string | null;
  /** Feature flags of the active organisation (org_settings.features). */
  flags: Record<string, boolean>;
  platformAdmin: boolean;
}

const e = (key: NavKey, to: string, ...match: string[]): NavEntry => ({
  key,
  to,
  match: match.length ? match : [to],
});

const INTERNAL: OrgRole[] = [
  "owner",
  "admin",
  "compliance_lead",
  "reviewer",
  "legal",
  "creator",
  "viewer",
];
/**
 * Which organisation roles see each page (sidebar + direct URL). Least privilege per role (D168): a page is listed
 * only where the role has work to do on it. Data on every page is still filtered by RLS/RPCs; this table only
 * decides navigation and the route guard. Pages tied to an action use the matrix (lib/permissions.ts).
 */
export const PAGE_ROLES: Partial<Record<NavKey, (role: OrgRole) => boolean>> = {
  dashboard: () => true,
  promotions: () => true,
  // Partners create only through their partner link (matrix: «عبر رابط الشريك فقط»), never from /new.
  new: (r) => INTERNAL.includes(r) && can(r, "create_promotion"),
  queue: (r) => can(r, "decide_review") || can(r, "assign_reviewer") || can(r, "legal_opinion"),
  rules: (r) => INTERNAL.includes(r),
  // Managers edit; the viewer (auditor) reads. RLS internal_rules_read matches.
  companyRules: (r) => can(r, "manage_company_rules") || r === "viewer",
  // Reference libraries for the people who write, review or audit advertisements (not legal, not externals).
  claims: (r) => ["owner", "admin", "compliance_lead", "reviewer", "creator", "viewer"].includes(r),
  disclaimers: (r) =>
    ["owner", "admin", "compliance_lead", "reviewer", "creator", "viewer"].includes(r),
  products: (r) =>
    ["owner", "admin", "compliance_lead", "reviewer", "creator", "viewer"].includes(r),
  // Organisation administration: managers act, the viewer audits read-only.
  team: (r) => can(r, "manage_members") || r === "viewer",
  roles: (r) => can(r, "manage_members") || r === "viewer",
  features: (r) => can(r, "manage_settings"),
  // D239: the subscription is managed by owner/admin (the server enforces it); other roles have no billing work.
  billing: (r) => can(r, "manage_settings"),
  analytics: (r) => can(r, "view_analytics"),
  audit: (r) => ["owner", "admin", "compliance_lead", "viewer"].includes(r),
  ask: (r) => INTERNAL.includes(r),
};
/** Pages that also need an organisation feature flag. */
const PAGE_FLAG: Partial<Record<NavKey, string>> = {
  companyRules: "internal_rules",
  analytics: "analytics",
  ask: "ask_saleem",
};

/** Whether the signed-in user may see a page (sidebar entry and direct URL). */
export function canSeePage(
  key: NavKey,
  { role, flags, platformAdmin }: Omit<NavInput, "orgId">,
): boolean {
  if (key.startsWith("admin")) return platformAdmin;
  const flag = PAGE_FLAG[key];
  if (flag && role !== null && !flags[flag]) return false;
  // D211: the personal workspace (no organisation): its own pages, never enterprise ones. Ask SALEEM is personal-scoped.
  if (role === null)
    return [
      "dashboard",
      "promotions",
      "new",
      "archive",
      "rules",
      "studio",
      "ask",
      "settings",
      "billing",
    ].includes(key);
  if (key === "archive") return false; // the pre-v2 archive belongs to personal accounts
  return PAGE_ROLES[key]?.(role) ?? false;
}

/** The page a path belongs to, for the route guard (detail pages inherit their list page). */
export function pageForPath(pathname: string): NavKey | null {
  const table: [NavKey, string][] = [
    ["new", "/new"],
    ["queue", "/queue"],
    ["archive", "/archive"],
    ["companyRules", "/company-rules"],
    ["claims", "/claims"],
    ["disclaimers", "/disclaimers"],
    ["products", "/products"],
    ["team", "/org"],
    ["roles", "/roles"],
    ["features", "/features"],
    ["billing", "/billing"],
    ["analytics", "/analytics"],
    ["audit", "/audit"],
    ["ask", "/ask"],
    ["adminMetrics", "/admin"],
  ];
  // «/org» alone lists the user's organisations (and creates one); only an organisation's own page is «team».
  if (pathname === "/org") return null;
  return table.find(([, p]) => pathname === p || pathname.startsWith(`${p}/`))?.[0] ?? null;
}

/**
 * The personal workspace's navigation: the creator shell (D249 pass; supersedes D219 and the first FE redesign). The
 * check is the primary action (the sidebar lifts «new» into its top button), then one flat list — home, my ads with
 * their results, Studio, Ask, the rulebook — and a footer with the plan-and-usage card and settings. Smart correction
 * opens from each result. No review queue, team, roles, campaigns, products, company rules, partners, legal, risk
 * acceptance, organisation administration or analytics.
 */
export function buildPersonalNav(platformAdmin = false): NavGroup[] {
  const p = (key: NavKey, to: string, ...match: string[]) => ({
    ...e(key, to, ...match),
    labelKey: `work.shell.nav.${key}`,
  });
  const groups: NavGroup[] = [
    {
      key: "personal",
      labelKey: "work.shell.group.personal",
      bare: true,
      items: [
        p("dashboard", "/dashboard"),
        p("new", "/new"),
        p("promotions", "/promotions", "/promotions", "/checks", "/archive"),
        p("studio", "/studio"),
        p("ask", "/ask"),
        p("rules", "/rules"),
      ],
    },
    {
      key: "personalAccount",
      labelKey: "work.shell.group.personalAccount",
      footer: true,
      items: [p("billing", "/billing"), p("settings", "/settings")],
    },
  ];
  if (platformAdmin) groups.push(platformGroup());
  return groups;
}

const platformGroup = (): NavGroup => ({
  key: "platform",
  collapsible: true,
  open: false,
  items: [
    e("adminMetrics", "/admin/metrics"),
    e("adminRules", "/admin/rules"),
    e("adminEval", "/admin/eval"),
    e("adminCalibration", "/admin/calibration"),
  ],
});

/**
 * An organisation's navigation: the daily work first (home, ads, new ad, reviews), then two foldable groups —
 * compliance references and organisation administration. Entries come only from `canSeePage` (the permission matrix);
 * nothing here grants or hides a permission.
 */
export function buildNav(input: NavInput): NavGroup[] {
  const { orgId } = input;
  if (input.role === null && !orgId) return buildPersonalNav(input.platformAdmin);
  const see = (k: NavKey) => canSeePage(k, input);
  const w = (key: NavKey, to: string, ...match: string[]): NavEntry => ({
    ...e(key, to, ...match),
    labelKey: `work.nav.${key}`,
  });
  const groups: NavGroup[] = [];
  const push = (
    key: NavGroup["key"],
    items: (NavEntry | false)[],
    extra: Partial<NavGroup> = {},
  ) => {
    const list = items.filter((i): i is NavEntry => Boolean(i));
    if (list.length) groups.push({ key, labelKey: `work.nav.group.${key}`, items: list, ...extra });
  };
  push(
    "work",
    [
      see("dashboard") && w("dashboard", "/dashboard"),
      see("promotions") && w("promotions", "/promotions", "/promotions", "/checks"),
      see("new") && w("new", "/new"),
      see("queue") && w("queue", "/queue"),
      see("archive") && w("archive", "/archive"),
    ],
    { bare: true },
  );
  push(
    "compliance",
    [
      see("rules") && w("rules", "/rules"),
      see("companyRules") && w("companyRules", "/company-rules"),
      see("claims") && w("claims", "/claims"),
      see("disclaimers") && w("disclaimers", "/disclaimers"),
      see("products") && w("products", "/products"),
      // Ask SALEEM sits with the references it answers from (no single-entry «help» group).
      Boolean(orgId) && see("ask") && w("ask", "/ask"),
    ],
    { collapsible: true, open: true },
  );
  // Compliance tracking: what was decided and how the work is going (managers and the auditor).
  push(
    "tracking",
    [see("analytics") && w("analytics", "/analytics"), see("audit") && w("audit", "/audit")],
    { collapsible: true, open: true },
  );
  if (orgId)
    push(
      "organization",
      [
        see("team") && w("team", `/org/${orgId}`, "/org"),
        see("roles") && w("roles", "/roles"),
        see("features") && w("features", "/features"),
        see("billing") && w("billing", "/billing"),
      ],
      { collapsible: true, open: true },
    );
  if (input.platformAdmin) groups.push(platformGroup());
  return groups;
}

/**
 * The mobile bottom bar: up to four destinations around the role's main action. `action` is «new» (check / new ad),
 * shown as the raised centre button; the destinations are home, the ads, then the review queue or a tool. Everything
 * else is in the «القائمة» drawer.
 */
export function primaryMobile(groups: NavGroup[]): { action: NavEntry | null; items: NavEntry[] } {
  const all = groups.flatMap((g) => g.items);
  const action = all.find((i) => i.key === "new") ?? null;
  const order: NavKey[] = ["dashboard", "promotions", "queue", "studio", "ask", "rules"];
  const items = order
    .map((k) => all.find((i) => i.key === k))
    .filter((x): x is NavEntry => Boolean(x))
    .slice(0, 3);
  return { action, items };
}

export const isActive = (i: NavEntry, pathname: string) =>
  i.match.some((m) => pathname === m || pathname.startsWith(`${m}/`));

/** The nav entry a path belongs to, and whether the path is deeper than it (detail page → a back link). */
export function sectionFor(
  groups: NavGroup[],
  pathname: string,
): { entry: NavEntry; nested: boolean } | null {
  let best: { entry: NavEntry; len: number; nested: boolean } | null = null;
  for (const entry of groups.flatMap((g) => g.items))
    for (const m of entry.match) {
      const exact = pathname === m || pathname === entry.to;
      if ((exact || pathname.startsWith(`${m}/`)) && (!best || m.length > best.len))
        best = { entry, len: m.length, nested: !exact && pathname !== entry.to };
    }
  return best && { entry: best.entry, nested: best.nested };
}
