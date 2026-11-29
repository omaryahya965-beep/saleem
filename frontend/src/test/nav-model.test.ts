import { describe, expect, it } from "vitest";
import {
  buildNav,
  canSeePage,
  pageForPath,
  primaryMobile,
  sectionFor,
} from "@/components/layout/navModel";
import { ORG_ROLES, can, type OrgRole } from "@/lib/permissions";
import arBase from "@/i18n/ar.json";
import enBase from "@/i18n/en.json";
import { arModules, loadEnModules } from "@/i18n/modules";

const arDict = { ...arBase, ...arModules };
const enDict = { ...enBase, ...(await loadEnModules()) };

const ALL = { internal_rules: true, analytics: true, ask_saleem: true };
const keys = (role: OrgRole | null, flags: Record<string, boolean> = ALL, platformAdmin = false) =>
  buildNav({ role, orgId: role ? "org1" : null, flags, platformAdmin }).flatMap((g) =>
    g.items.map((i) => i.key),
  );
const groups = (role: OrgRole | null) =>
  buildNav({ role, orgId: "org1", flags: ALL, platformAdmin: false }).map((g) => g.key);

// The intended sidebar of every role (D168, least privilege). Any change here is a permission change: review it.
const EXPECTED: Record<OrgRole, string[]> = {
  owner: [
    "dashboard",
    "promotions",
    "new",
    "queue",
    "rules",
    "companyRules",
    "claims",
    "disclaimers",
    "products",
    "ask",
    "analytics",
    "audit",
    "team",
    "roles",
    "features",
    "billing",
  ],
  admin: [
    "dashboard",
    "promotions",
    "new",
    "queue",
    "rules",
    "companyRules",
    "claims",
    "disclaimers",
    "products",
    "ask",
    "analytics",
    "audit",
    "team",
    "roles",
    "features",
    "billing",
  ],
  compliance_lead: [
    "dashboard",
    "promotions",
    "queue",
    "rules",
    "companyRules",
    "claims",
    "disclaimers",
    "products",
    "ask",
    "analytics",
    "audit",
  ],
  reviewer: [
    "dashboard",
    "promotions",
    "queue",
    "rules",
    "claims",
    "disclaimers",
    "products",
    "ask",
  ],
  legal: ["dashboard", "promotions", "queue", "rules", "ask"],
  creator: ["dashboard", "promotions", "new", "rules", "claims", "disclaimers", "products", "ask"],
  external_uploader: ["dashboard", "promotions"],
  external_reviewer: ["dashboard", "promotions"],
  viewer: [
    "dashboard",
    "promotions",
    "rules",
    "companyRules",
    "claims",
    "disclaimers",
    "products",
    "ask",
    "analytics",
    "audit",
    "team",
    "roles",
  ],
};

describe("navigation model (one table for sidebar and route guard)", () => {
  it.each(ORG_ROLES)("%s sees exactly its pages", (r) => {
    expect(keys(r)).toEqual(EXPECTED[r]);
  });

  it("no page is offered for an action the role cannot take", () => {
    for (const r of ORG_ROLES) {
      const k = keys(r);
      if (k.includes("new")) expect(can(r, "create_promotion"), r).toBe(true);
      if (k.includes("features")) expect(can(r, "manage_settings"), r).toBe(true);
      if (k.includes("analytics")) expect(can(r, "view_analytics"), r).toBe(true);
      if (k.includes("queue"))
        expect(
          can(r, "decide_review") || can(r, "assign_reviewer") || can(r, "legal_opinion"),
          r,
        ).toBe(true);
      // Company rules and team: managers act; the viewer only reads (server: RLS read, RPC writes role-checked).
      if (k.includes("companyRules"))
        expect(can(r, "manage_company_rules") || r === "viewer", r).toBe(true);
      if (k.includes("team")) expect(can(r, "manage_members") || r === "viewer", r).toBe(true);
    }
  });

  it("external partners and reviewers get a minimal, isolated navigation", () => {
    for (const r of ["external_uploader", "external_reviewer"] as const)
      expect(groups(r)).toEqual(["work"]);
  });

  it("feature flags hide their pages; platform pages only for platform admins", () => {
    expect(
      keys("owner", {}).filter((x) => ["companyRules", "analytics", "ask"].includes(x)),
    ).toEqual([]);
    expect(keys("owner")).not.toContain("adminMetrics");
    expect(keys("owner", ALL, true)).toContain("adminMetrics");
  });

  it("the personal workspace has its own navigation and no enterprise page (D211, FE redesign)", () => {
    // D249 creator shell: the check first, then one flat list (home, my ads, Studio, Ask, the rulebook); the plan card
    // and settings sit at the foot. Studio and settings stay unguarded pages.
    expect(keys(null)).toEqual([
      "dashboard",
      "new",
      "promotions",
      "studio",
      "ask",
      "rules",
      "billing",
      "settings",
    ]);
    const nav = buildNav({ role: null, orgId: null, flags: {}, platformAdmin: false });
    expect(nav.map((g) => g.key)).toEqual(["personal", "personalAccount"]);
    expect(nav.find((g) => g.key === "personalAccount")?.footer).toBe(true);
    expect(nav.flatMap((g) => g.items).find((i) => i.key === "studio")?.match).toEqual(["/studio"]);
    expect(canSeePage("studio", { role: null, flags: {}, platformAdmin: false })).toBe(true);
    expect(canSeePage("settings", { role: null, flags: {}, platformAdmin: false })).toBe(true);
    expect(pageForPath("/studio")).toBeNull();
    for (const k of [
      "queue",
      "team",
      "roles",
      "features",
      "analytics",
      "audit",
      "companyRules",
      "claims",
      "disclaimers",
      "products",
    ] as const)
      expect(canSeePage(k, { role: null, flags: {}, platformAdmin: false })).toBe(false);
    // The pre-v2 personal archive stays reachable (it is under «إعلاناتي»), Ask needs no organisation flag.
    expect(canSeePage("archive", { role: null, flags: {}, platformAdmin: false })).toBe(true);
    expect(canSeePage("ask", { role: null, flags: {}, platformAdmin: false })).toBe(true);
  });

  it("the route guard maps every guarded path to its page (detail pages inherit)", () => {
    expect(pageForPath("/queue")).toBe("queue");
    expect(pageForPath("/org/abc")).toBe("team");
    expect(pageForPath("/org")).toBeNull(); // the organisations list / create page is open to every signed-in user
    expect(pageForPath("/admin/rules")).toBe("adminMetrics");
    expect(pageForPath("/promotions/123")).toBeNull(); // record access is decided by RLS (not found)
    expect(pageForPath("/checks/123")).toBeNull();
    expect(pageForPath("/settings")).toBeNull();
    // Typing a hidden URL: the guard refuses exactly what the sidebar hides.
    for (const r of ORG_ROLES)
      for (const [path, key] of [
        ["/new", "new"],
        ["/audit", "audit"],
        ["/features", "features"],
        ["/claims", "claims"],
        ["/org/x", "team"],
      ] as const)
        expect(
          `${r}${path}:${canSeePage(key, { role: r, flags: ALL, platformAdmin: false })}`,
        ).toBe(`${r}${path}:${EXPECTED[r].includes(key)}`);
  });

  it("every entry and group has a label in both languages (module keys)", () => {
    const leaf = (o: unknown, k: string) =>
      k.split(".").reduce<unknown>((x, p) => (x as Record<string, unknown> | undefined)?.[p], o);
    for (const r of [...ORG_ROLES, null])
      for (const g of buildNav({
        role: r,
        orgId: r ? "o" : null,
        flags: ALL,
        platformAdmin: false,
      }))
        for (const k of [g.labelKey, ...g.items.map((i) => i.labelKey)]) {
          expect(k, `${r}:${g.key}`).toBeTruthy();
          expect(typeof leaf(arDict, k!), k).toBe("string");
          expect(typeof leaf(enDict, k!), k).toBe("string");
        }
  });

  it("only the secondary groups fold; the daily work and the personal workspace never do", () => {
    for (const r of ORG_ROLES) {
      const nav = buildNav({ role: r, orgId: "o", flags: ALL, platformAdmin: false });
      expect(nav.find((g) => g.key === "work")?.collapsible, r).toBeFalsy();
      for (const g of nav.filter((x) => x.key !== "work"))
        expect(g.collapsible, `${r}:${g.key}`).toBe(true);
    }
    const personal = buildNav({ role: null, orgId: null, flags: {}, platformAdmin: false });
    expect(personal.some((g) => g.collapsible)).toBe(false);
  });

  it("the mobile bar: home and the ads around the role's main action (raised), then the queue or a tool", () => {
    const mobile = (r: OrgRole | null) => {
      const m = primaryMobile(
        buildNav({ role: r, orgId: r ? "o" : null, flags: ALL, platformAdmin: false }),
      );
      return [m.action?.key ?? null, ...m.items.map((i) => i.key)];
    };
    expect(mobile(null)).toEqual(["new", "dashboard", "promotions", "studio"]);
    expect(mobile("creator")).toEqual(["new", "dashboard", "promotions", "ask"]);
    expect(mobile("reviewer")).toEqual([null, "dashboard", "promotions", "queue"]);
    expect(mobile("owner")).toEqual(["new", "dashboard", "promotions", "queue"]);
    expect(mobile("external_uploader")).toEqual([null, "dashboard", "promotions"]);
  });

  it("mobile bottom bar has at most four destinations besides the main action", () => {
    for (const r of [...ORG_ROLES, null])
      expect(
        primaryMobile(buildNav({ role: r, orgId: "o", flags: ALL, platformAdmin: true })).items
          .length,
      ).toBeLessThanOrEqual(3);
  });

  it("the top bar's back link: a detail page points back to its nav entry", () => {
    const nav = buildNav({ role: "owner", orgId: "o1", flags: ALL, platformAdmin: false });
    expect(sectionFor(nav, "/promotions")).toMatchObject({
      entry: { key: "promotions" },
      nested: false,
    });
    expect(sectionFor(nav, "/promotions/abc")).toMatchObject({
      entry: { key: "promotions" },
      nested: true,
    });
    expect(sectionFor(nav, "/org/o1")).toMatchObject({ entry: { key: "team" }, nested: false });
    expect(sectionFor(nav, "/dashboard")).toMatchObject({
      entry: { key: "dashboard" },
      nested: false,
    });
    expect(sectionFor(nav, "/somewhere")).toBeNull();
    const personal = buildNav({ role: null, orgId: null, flags: {}, platformAdmin: false });
    expect(sectionFor(personal, "/checks/1")).toMatchObject({
      entry: { key: "promotions" },
      nested: true,
    });
  });
});
