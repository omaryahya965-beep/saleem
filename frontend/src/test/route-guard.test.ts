// R17: the shell route guard. pageAllowed keeps the old rule (the page is a nav item) and additionally allows a page
// canSeePage permits whose path sits under a nav item's match list. Exhaustive check: across every guarded prefix,
// the personal account and every org role (flags on and off, platform admin or not), the ONLY behaviour change is the
// personal /archive.
import { describe, expect, it } from "vitest";
import { pageAllowed } from "@/components/layout/routeGuard";
import {
  buildNav,
  pageForPath,
  type NavGroup,
  type NavInput,
  type NavKey,
} from "@/components/layout/navModel";
import { ORG_ROLES, type OrgRole } from "@/lib/permissions";

const oldRule = (page: NavKey, groups: NavGroup[]) =>
  groups.some((g) =>
    g.items.some((i) => i.key === page || (page === "adminMetrics" && i.key.startsWith("admin"))),
  );

const PATHS = [
  "/new",
  "/queue",
  "/archive",
  "/archive/abc",
  "/company-rules",
  "/claims",
  "/disclaimers",
  "/products",
  "/org/o1",
  "/org/o1/campaigns/c1",
  "/roles",
  "/features",
  "/billing",
  "/analytics",
  "/audit",
  "/ask",
  "/admin/metrics",
  "/admin/rules",
  "/admin/eval",
  "/admin/calibration",
];
const ALL_FLAGS = { internal_rules: true, analytics: true, ask_saleem: true };

function inputs(): { name: string; input: NavInput }[] {
  const out: { name: string; input: NavInput }[] = [];
  for (const platformAdmin of [false, true]) {
    out.push({
      name: `personal${platformAdmin ? "+admin" : ""}`,
      input: { role: null, orgId: null, flags: {}, platformAdmin },
    });
    for (const role of ORG_ROLES as readonly OrgRole[])
      for (const flags of [{}, ALL_FLAGS])
        out.push({
          name: `${role}${Object.keys(flags).length ? "+flags" : ""}${platformAdmin ? "+admin" : ""}`,
          input: { role, orgId: "o1", flags, platformAdmin },
        });
  }
  return out;
}

const allowed = (input: NavInput, path: string) => {
  const page = pageForPath(path)!;
  return pageAllowed(page, path, buildNav(input), input);
};
const personal: NavInput = { role: null, orgId: null, flags: {}, platformAdmin: false };

describe("route guard (R17)", () => {
  it("personal /archive and /archive/$id are allowed", () => {
    expect(allowed(personal, "/archive")).toBe(true);
    expect(allowed(personal, "/archive/abc")).toBe(true);
  });

  it("org /archive stays denied; personal /queue stays denied", () => {
    for (const role of ORG_ROLES)
      expect(
        allowed({ role, orgId: "o1", flags: ALL_FLAGS, platformAdmin: false }, "/archive"),
      ).toBe(false);
    expect(allowed(personal, "/queue")).toBe(false);
  });

  it("the only change from the old rule, over every guarded path and every role, is the personal archive", () => {
    const changes: string[] = [];
    for (const { name, input } of inputs())
      for (const path of PATHS) {
        const page = pageForPath(path);
        expect(page, path).not.toBeNull();
        const groups = buildNav(input);
        const before = oldRule(page!, groups);
        const after = pageAllowed(page!, path, groups, input);
        if (after && !before) changes.push(`${name} ${path}`);
        expect(before && !after, `${name} ${path} newly denied`).toBe(false);
      }
    expect(changes).toEqual([
      "personal /archive",
      "personal /archive/abc",
      "personal+admin /archive",
      "personal+admin /archive/abc",
    ]);
  });
});
