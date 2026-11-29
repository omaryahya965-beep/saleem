// ENTRY (owner redesign §7–§8): the pure plan model behind /pricing, /billing and the sign-in / sign-up entry.
// - Plan feature lines list only what is enforced or really available (entitlement audit, SALEEM_BUSINESS_MODEL.md §3):
//   history, version comparison and export are on every plan; there is no priority lane, so it is never listed.
// - Plan CTA routing (§8, mandatory): the free plan leads to the individual demo / sign-in entry; paid plans lead to a
//   paid-plan path (signed out: a plan-specific sign-up that keeps ?plan= and ends on the order summary; signed in:
//   /billing with that plan's order summary); Enterprise leads to the "by contract" path. Never the same flow.
import type { TKey } from "@/i18n";
import { planPrice, type Plan, type PlanInterval } from "@/lib/api/billing";

type T = (k: TKey, p?: Record<string, string | number>) => string;

export const ALLOWANCE_KEYS = ["analysis", "correction", "script", "ask"] as const;
export type AllowanceKey = (typeof ALLOWANCE_KEYS)[number];

/** The kind of plan for CTA purposes. */
export type PlanKind = "free" | "paid" | "contract";

export function planKind(plan: Pick<Plan, "contact_sales" | "price_monthly_sar">): PlanKind {
  if (plan.contact_sales) return "contract";
  return (plan.price_monthly_sar ?? 0) > 0 ? "paid" : "free";
}

export interface PlanCta {
  kind: PlanKind;
  to: "/login" | "/signup" | "/billing" | "/dashboard" | "/pricing";
  search: Record<string, string>;
  hash?: string;
}

/**
 * Where a plan's main button leads.
 *
 * | plan        | signed out                                             | signed in                          |
 * |-------------|--------------------------------------------------------|------------------------------------|
 * | free        | /login?demo=individual (individual demo / sign-in)     | /dashboard (already on Free+)      |
 * | paid        | /signup?plan=&interval=(&intent=business)              | /billing?plan=&interval=           |
 * | enterprise  | /pricing?audience=business#enterprise (by contract)    | same                               |
 */
export function planCta(
  plan: Pick<Plan, "id" | "audience" | "contact_sales" | "price_monthly_sar">,
  interval: PlanInterval,
  signedIn: boolean,
): PlanCta {
  const kind = planKind(plan);
  if (kind === "contract")
    return { kind, to: "/pricing", search: { audience: "business" }, hash: "enterprise" };
  if (kind === "free")
    return signedIn
      ? { kind, to: "/dashboard", search: {} }
      : { kind, to: "/login", search: { demo: "individual" } };
  if (signedIn) return { kind, to: "/billing", search: { plan: plan.id, interval } };
  return {
    kind,
    to: "/signup",
    search: {
      plan: plan.id,
      interval,
      ...(plan.audience === "business" ? { intent: "business" } : {}),
    },
  };
}

/** Where to go after signing in / signing up from a paid-plan entry: that plan's order summary. */
export function checkoutTarget(plan: string | undefined, interval: PlanInterval | undefined) {
  if (!plan) return null;
  return { to: "/billing" as const, search: { plan, interval: interval ?? "month" } };
}

/** A safe in-app redirect target (rejects absolute and protocol-relative URLs such as //host). */
export function safeRedirect(v: unknown): string | undefined {
  return typeof v === "string" && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\")
    ? v
    : undefined;
}

export const PLAN_ID_RE = /^[a-z_]{2,32}$/;

/** Feature lines that are enforced or really available, from a plan's entitlements (C4 `plans.features`). */
export function planFeatureLines(plan: Pick<Plan, "features" | "audience">, t: T): string[] {
  const f = plan.features;
  const lines: string[] = [];
  if (f["fix"] === "limited") lines.push(t("billing.plans.features.fixLimited"));
  else if (f["fix"] === true) lines.push(t("billing.plans.features.fix"));
  if (f["studio"] === "limited") lines.push(t("billing.plans.features.studioLimited"));
  else if (f["studio"] === true) lines.push(t("billing.plans.features.studio"));
  if (f["review_workflow"] === true) lines.push(t("billing.plans.features.review_workflow"));
  if (f["company_rules"] === true) lines.push(t("billing.plans.features.company_rules"));
  if (f["risk_acceptance"] === true) lines.push(t("billing.pricing.features.risk_acceptance"));
  if (f["audit_export"] === true) lines.push(t("billing.pricing.features.audit_export"));
  if (plan.audience === "business" && "partner_links" in f) {
    const n = f["partner_links"];
    if (typeof n === "number" && n > 0) lines.push(t("billing.plans.features.partnerLinks", { n }));
    else if (n === null) lines.push(t("billing.plans.features.partnerLinksUnlimited"));
  }
  if (f["api"] === true) lines.push(t("billing.pricing.features.api"));
  if (f["analytics"] === true) lines.push(t("billing.pricing.features.analytics"));
  if (f["dedicated_rule_packs"] === true)
    lines.push(t("billing.pricing.agreement.dedicated_rule_packs"));
  if (f["sla"] === true) lines.push(t("billing.pricing.agreement.sla"));
  return lines;
}

/** What a plan adds over the previous plan of its family ("everything in X, plus …"). */
export function addedLines(
  plan: Pick<Plan, "features" | "audience">,
  previous: Pick<Plan, "features" | "audience"> | undefined,
  t: T,
): string[] {
  const mine = planFeatureLines(plan, t);
  if (!previous) return mine;
  const before = new Set(planFeatureLines(previous, t));
  return mine.filter((l) => !before.has(l));
}

/** The recommended plan of a family: the first paid self-service plan (Creator, Team). */
export function recommendedOf(plans: Plan[]): string | undefined {
  return plans.find((p) => planKind(p) === "paid")?.id;
}

/** Yearly saving in SAR against twelve monthly payments, or null. */
export function yearlySaving(plan: Plan): number | null {
  const m = planPrice(plan, "month");
  const y = planPrice(plan, "year");
  if (!m || !y) return null;
  return Math.max(0, m * 12 - y);
}
