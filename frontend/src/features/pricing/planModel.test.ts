// ENTRY (owner redesign §8, mandatory): the pricing CTA routing. Free → the individual demo / sign-in entry; paid →
// a paid-plan path (plan-specific sign-up keeping ?plan= when signed out, the plan's order summary on /billing when
// signed in); Enterprise → the contract path. A paid CTA never behaves like the free one.
import { describe, expect, it } from "vitest";
import type { Plan } from "@/lib/api/billing";
import {
  addedLines,
  checkoutTarget,
  planCta,
  planKind,
  recommendedOf,
  safeRedirect,
  yearlySaving,
} from "./planModel";

const plan = (id: string, monthly: number | null, extra: Partial<Plan> = {}): Plan => ({
  id,
  name_ar: id,
  name_en: id,
  audience: "individual",
  price_monthly_sar: monthly,
  price_yearly_sar: monthly === null ? null : monthly * 10,
  seats: 1,
  limits: {},
  features: {},
  contact_sales: false,
  tagline_ar: null,
  tagline_en: null,
  sort: 0,
  ...extra,
});
const free = plan("free", 0, { features: { fix: "limited", studio: "limited" } });
const creator = plan("creator", 59, { features: { fix: true, studio: true } });
const pro = plan("creator_pro", 149, { features: { fix: true, studio: true } });
const team = plan("team", 799, {
  audience: "business",
  seats: 5,
  features: { review_workflow: true, company_rules: true, partner_links: 2 },
});
const business = plan("business", 2490, {
  audience: "business",
  seats: 20,
  features: { review_workflow: true, company_rules: true, partner_links: null, api: true },
});
const enterprise = plan("enterprise", null, {
  audience: "business",
  seats: null,
  contact_sales: true,
});
const t = (k: string, p?: Record<string, string | number>) => (p ? `${k}:${JSON.stringify(p)}` : k);

describe("plan kind", () => {
  it("classifies free, paid and contract plans", () => {
    expect(planKind(free)).toBe("free");
    expect(planKind(creator)).toBe("paid");
    expect(planKind(team)).toBe("paid");
    expect(planKind(enterprise)).toBe("contract");
  });
});

describe("pricing CTA routing (§8)", () => {
  it("free, signed out → the individual demo / sign-in entry", () => {
    expect(planCta(free, "month", false)).toEqual({
      kind: "free",
      to: "/login",
      search: { demo: "individual" },
    });
  });
  it("free, signed in → the user's workspace (never a checkout)", () => {
    expect(planCta(free, "year", true)).toEqual({ kind: "free", to: "/dashboard", search: {} });
  });
  it("paid individual, signed out → plan-specific sign-up keeping plan and interval", () => {
    expect(planCta(creator, "month", false)).toEqual({
      kind: "paid",
      to: "/signup",
      search: { plan: "creator", interval: "month" },
    });
    expect(planCta(pro, "year", false).search).toEqual({ plan: "creator_pro", interval: "year" });
  });
  it("paid business, signed out → plan-specific company sign-up", () => {
    expect(planCta(team, "month", false)).toEqual({
      kind: "paid",
      to: "/signup",
      search: { plan: "team", interval: "month", intent: "business" },
    });
    expect(planCta(business, "year", false).search).toEqual({
      plan: "business",
      interval: "year",
      intent: "business",
    });
  });
  it("paid, signed in → that plan's order summary on /billing", () => {
    for (const p of [creator, pro, team, business])
      for (const i of ["month", "year"] as const)
        expect(planCta(p, i, true)).toEqual({
          kind: "paid",
          to: "/billing",
          search: { plan: p.id, interval: i },
        });
  });
  it("enterprise → the contract path, signed in or out", () => {
    for (const signedIn of [false, true])
      expect(planCta(enterprise, "month", signedIn)).toEqual({
        kind: "contract",
        to: "/pricing",
        search: { audience: "business" },
        hash: "enterprise",
      });
  });
  it("a paid CTA never shares the free flow", () => {
    for (const signedIn of [false, true]) {
      const f = planCta(free, "month", signedIn);
      for (const p of [creator, pro, team, business]) {
        const c = planCta(p, "month", signedIn);
        expect(c.to).not.toBe(f.to);
        expect(c.search["plan"]).toBe(p.id);
      }
    }
  });
});

describe("entry helpers", () => {
  it("after sign-in from a paid entry, goes to that plan's order summary", () => {
    expect(checkoutTarget("creator", "year")).toEqual({
      to: "/billing",
      search: { plan: "creator", interval: "year" },
    });
    expect(checkoutTarget("team", undefined)?.search.interval).toBe("month");
    expect(checkoutTarget(undefined, "month")).toBeNull();
  });
  it("rejects open redirects", () => {
    expect(safeRedirect("/checks/1")).toBe("/checks/1");
    expect(safeRedirect("//evil.example")).toBeUndefined();
    expect(safeRedirect("/\\evil.example")).toBeUndefined();
    expect(safeRedirect("https://evil.example")).toBeUndefined();
    expect(safeRedirect(42)).toBeUndefined();
  });
});

describe("plan presentation", () => {
  it("recommends the first paid plan of each family", () => {
    expect(recommendedOf([free, creator, pro])).toBe("creator");
    expect(recommendedOf([team, business, enterprise])).toBe("team");
  });
  it("lists what a plan adds over the previous one", () => {
    expect(addedLines(creator, free, t as never)).toEqual([
      "billing.plans.features.fix",
      "billing.plans.features.studio",
    ]);
    expect(addedLines(pro, creator, t as never)).toEqual([]);
    expect(addedLines(business, team, t as never)).toEqual([
      "billing.plans.features.partnerLinksUnlimited",
      "billing.pricing.features.api",
    ]);
  });
  it("yearly saves two months", () => {
    expect(yearlySaving(creator)).toBe(118);
    expect(yearlySaving(team)).toBe(1598);
    expect(yearlySaving(free)).toBeNull();
    expect(yearlySaving(enterprise)).toBeNull();
  });
});
