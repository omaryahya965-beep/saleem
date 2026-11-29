// Final polish (BE): the billing logic the plan pages rely on mirrors the server (simulate_checkout, seat limits,
// VAT) and the plan cards claim only enforced or really available features.
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("@/lib/api/auth", () => ({ useAuth: () => ({ user: null, session: null, ready: true }) }));

import {
  amountDueNow,
  billingErrorCode,
  billingErrorMessage,
  monthlyEquivalent,
  planChangeKind,
  seatDetail,
  seatsOver,
  toPlan,
  withVat,
  BillingError,
  type MySubscription,
  type Plan,
} from "@/lib/api/billing";
import { planFeatureLines } from "@/features/pricing/PricingPage";

const plan = (id: string, monthly: number | null, extra: Partial<Plan> = {}): Plan => ({
  id,
  name_ar: id,
  name_en: id,
  audience: "business",
  price_monthly_sar: monthly,
  price_yearly_sar: monthly === null ? null : monthly * 10,
  seats: 5,
  limits: {},
  features: {},
  contact_sales: false,
  tagline_ar: null,
  tagline_en: null,
  sort: 0,
  ...extra,
});
const team = plan("team", 1190, { seats: 5 });
const business = plan("business", 3490, { seats: 20 });
const enterprise = plan("enterprise", null, { seats: null, contact_sales: true });
const free = plan("free", 0, { audience: "individual", seats: 1 });
const creator = plan("creator", 89, { audience: "individual", seats: 1 });

const sub = (
  p: Plan,
  s: Partial<NonNullable<MySubscription["subscription"]>> | null,
  seatsUsed = 1,
): MySubscription => ({
  plan: {
    id: p.id,
    name_ar: p.name_ar,
    name_en: p.name_en,
    audience: p.audience,
    price_monthly_sar: p.price_monthly_sar,
    price_yearly_sar: p.price_yearly_sar,
    seats: p.seats,
  },
  subscription: s
    ? { status: "active", current_period_end: null, simulated: true, interval: "month", ...s }
    : null,
  entitlements: { limits: {}, features: {}, seats: p.seats, seats_used: seatsUsed },
  usage: {},
  can_manage: true,
});

describe("planChangeKind mirrors simulate_checkout", () => {
  it("same plan and interval is current; switching to yearly is an upgrade, back to monthly a downgrade", () => {
    expect(planChangeKind(sub(team, {}), team, "month")).toBe("current");
    expect(planChangeKind(sub(team, {}), team, "year")).toBe("upgrade");
    expect(planChangeKind(sub(team, { interval: "year" }), team, "month")).toBe("downgrade");
  });
  it("more expensive per month is an upgrade, cheaper a downgrade (yearly compared by the monthly price)", () => {
    expect(planChangeKind(sub(team, {}), business, "month")).toBe("upgrade");
    expect(planChangeKind(sub(business, {}), team, "month")).toBe("downgrade");
    expect(planChangeKind(sub(business, {}), team, "year")).toBe("downgrade");
  });
  it("a trial, a lapsed organisation and a legacy organisation all check out", () => {
    expect(planChangeKind(sub(team, { status: "trialing" }), team, "month")).toBe("checkout");
    expect(planChangeKind(sub(free, null), team, "month")).toBe("checkout");
    expect(planChangeKind(sub(team, null), team, "month")).toBe("checkout");
  });
  it("free from a paid plan is a scheduled downgrade; free without a subscription is where you are", () => {
    expect(planChangeKind(sub(creator, {}), free, "month")).toBe("downgrade");
    expect(planChangeKind(sub(free, null), free, "month")).toBe("current");
  });
  it("plans by agreement are never checked out", () => {
    expect(planChangeKind(sub(business, {}), enterprise, "month")).toBe("contact");
  });
  it("only checkouts and upgrades are due now", () => {
    expect(amountDueNow("upgrade", team, "year")).toBe(11900);
    expect(amountDueNow("checkout", team, "month")).toBe(1190);
    expect(amountDueNow("downgrade", team, "month")).toBe(0);
  });
});

describe("VAT and display prices", () => {
  it("adds 15% VAT rounded to halalas, like billing_record", () => {
    expect(withVat(1190)).toEqual({ amount: 1190, vat: 178.5, total: 1368.5 });
    expect(withVat(89)).toEqual({ amount: 89, vat: 13.35, total: 102.35 });
    expect(withVat(34900).total).toBe(40135);
    expect(withVat(0)).toEqual({ amount: 0, vat: 0, total: 0 });
  });
  it("shows the monthly equivalent of a yearly price", () => {
    expect(monthlyEquivalent(team, "year")).toBe(992);
    expect(monthlyEquivalent(team, "month")).toBe(1190);
    expect(monthlyEquivalent(enterprise, "year")).toBeNull();
  });
});

describe("seats", () => {
  it("counts members over a plan's seats (no cap → 0)", () => {
    expect(seatsOver(6, team)).toBe(1);
    expect(seatsOver(5, team)).toBe(0);
    expect(seatsOver(50, enterprise)).toBe(0);
  });
  it("reads the server code and the seat numbers of an error", () => {
    const e = new BillingError("code:seat_limit", '{"used": 4, "limit": 5, "reserved": 1}');
    expect(billingErrorCode(e)).toBe("seat_limit");
    expect(seatDetail(e)).toEqual({ used: 4, reserved: 1, limit: 5 });
    expect(billingErrorCode(new Error("code:seats_over_limit"))).toBe("seats_over_limit");
    expect(billingErrorCode(new Error("permission denied for function x"))).toBe("forbidden");
    expect(billingErrorCode(new Error("boom"))).toBe("generic");
    expect(seatDetail(new BillingError("code:seat_limit", "not json"))).toBeNull();
    const t = (k: string, p?: Record<string, string | number>) =>
      p ? `${k}:${JSON.stringify(p)}` : k;
    expect(billingErrorMessage(e, t as never)).toBe(
      'billing.errors.seat_limit_detail:{"used":4,"reserved":1,"limit":5}',
    );
    expect(billingErrorMessage(new Error("code:seats_over_limit"), t as never)).toBe(
      "billing.errors.seats_over_limit",
    );
    expect(billingErrorMessage(new Error("code:weird"), t as never)).toBe("billing.errors.generic");
  });
});

describe("plan cards claim only real features", () => {
  const t = (k: string, p?: Record<string, string | number>) =>
    p ? `${k}:${JSON.stringify(p)}` : k;
  it("never lists priority, history or comparison as a plan feature; contract items are marked", () => {
    const p = toPlan({
      id: "enterprise",
      audience: "business",
      features: {
        priority: true,
        full_history: true,
        version_compare_export: true,
        api: true,
        risk_acceptance: true,
        sla: true,
        dedicated_rule_packs: true,
        partner_links: null,
      },
    })!;
    const lines = planFeatureLines(p, t as never);
    expect(lines.some((l) => /priority|full_history|version_compare/.test(l))).toBe(false);
    expect(lines).toContain("billing.pricing.agreement.sla");
    expect(lines).toContain("billing.pricing.agreement.dedicated_rule_packs");
    expect(lines).toContain("billing.pricing.features.api");
    expect(lines).toContain("billing.pricing.features.risk_acceptance");
    expect(lines).toContain("web.pricing.features.partnerLinksUnlimited");
  });
});
