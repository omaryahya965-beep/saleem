// Subscription catalogue (C4, D231): read-only access to the public plans for the pricing pages. Checkout, the
// current subscription and billing history belong to the account pages (later wave).
// `plan_catalog()` is granted to anon.
// The Supabase client is imported lazily so the public pages never wait for it on first paint.
import { useQuery } from "@tanstack/react-query";

export type PlanAudience = "individual" | "business";
export type PlanInterval = "month" | "year";

/** Monthly allowance per AI capability. `null` = no plan cap (custom contract); a missing key = 0. */
export type PlanLimits = Partial<
  Record<
    | "analysis"
    | "ask"
    | "script"
    | "correction"
    | "voice"
    | "image"
    | "video"
    | "rule_draft"
    | "rule_test",
    number | null
  >
>;

export interface Plan {
  id: string;
  name_ar: string;
  name_en: string;
  audience: PlanAudience;
  /** SAR excluding VAT; `null` when the price is by contract (contact sales). */
  price_monthly_sar: number | null;
  price_yearly_sar: number | null;
  /** `null` = custom. */
  seats: number | null;
  limits: PlanLimits;
  features: Record<string, unknown>;
  contact_sales: boolean;
  tagline_ar: string | null;
  tagline_en: string | null;
  sort: number;
}

/** VAT applied on top of every listed price (prices are shown excluding it). */
export const VAT_RATE = 0.15;

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v);

/** Normalises a `plans` row (numeric columns may arrive as strings). Rows without a valid audience are dropped. */
export function toPlan(row: Record<string, unknown>): Plan | null {
  const audience = row["audience"];
  if (audience !== "individual" && audience !== "business") return null;
  return {
    id: String(row["id"]),
    name_ar: String(row["name_ar"] ?? row["id"]),
    name_en: String(row["name_en"] ?? row["id"]),
    audience,
    price_monthly_sar: num(row["price_monthly_sar"]),
    price_yearly_sar: num(row["price_yearly_sar"]),
    seats: num(row["seats"]),
    limits: (row["limits"] as PlanLimits | null) ?? {},
    features: (row["features"] as Record<string, unknown> | null) ?? {},
    contact_sales: row["contact_sales"] === true,
    tagline_ar: (row["tagline_ar"] as string | null) ?? null,
    tagline_en: (row["tagline_en"] as string | null) ?? null,
    sort: num(row["sort"]) ?? 0,
  };
}

export async function fetchPlanCatalog(): Promise<Plan[]> {
  const { supabase } = await import("@/lib/supabase");
  const { data, error } = await supabase.rpc("plan_catalog");
  if (error) throw new Error(error.message);
  return ((data as Record<string, unknown>[] | null) ?? [])
    .map(toPlan)
    .filter((p): p is Plan => p !== null)
    .sort((a, b) => a.sort - b.sort);
}

/** Public plans, ordered. Reference data: cached for the session. */
export function usePlanCatalog() {
  return useQuery({
    queryKey: ["plan-catalog"],
    queryFn: fetchPlanCatalog,
    staleTime: 30 * 60_000,
    retry: 1,
  });
}

/** Price for the chosen interval (SAR, excl. VAT), or `null` when it is by contract. */
export function planPrice(plan: Plan, interval: PlanInterval): number | null {
  if (plan.contact_sales) return null;
  return interval === "year" ? plan.price_yearly_sar : plan.price_monthly_sar;
}

// ---- Account side (D239): the active workspace's plan, usage, simulated checkout and history -----------------------

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "expired";
export type UsageCapability =
  "analysis" | "ask" | "script" | "correction" | "voice" | "rule_draft" | "rule_test";

export interface MySubscription {
  plan: Pick<
    Plan,
    "id" | "name_ar" | "name_en" | "audience" | "price_monthly_sar" | "price_yearly_sar" | "seats"
  >;
  subscription: {
    id?: string;
    status: SubscriptionStatus;
    interval?: PlanInterval;
    current_period_start?: string;
    current_period_end: string | null;
    cancel_at_period_end?: boolean;
    trial_ends_at?: string | null;
    scheduled_plan?: string | null;
    scheduled_interval?: PlanInterval | null;
    simulated: boolean;
  } | null;
  entitlements: {
    limits: PlanLimits;
    features: Record<string, unknown>;
    seats: number | null;
    seats_used: number;
  };
  usage: Partial<Record<UsageCapability, { used: number; limit: number | null }>>;
  /** Owner/admin of the organisation, or the user for a personal workspace. */
  can_manage: boolean;
}

export interface BillingEvent {
  id: string;
  kind: "checkout" | "upgrade" | "downgrade" | "renewal" | "cancel" | "resume";
  amount_sar: number;
  vat_sar: number;
  total_sar: number;
  currency: "SAR";
  status: "simulated_paid" | "simulated_void";
  invoice_no: string | null;
  created_at: string;
  meta: Record<string, unknown>;
}

async function client() {
  return (await import("@/lib/supabase")).supabase;
}
const fail = (e: { message: string } | null) => {
  if (e) throw new Error(e.message);
};

export async function fetchMySubscription(org: string | null): Promise<MySubscription> {
  const { data, error } = await (await client()).rpc("my_subscription", { _org: org });
  fail(error);
  const raw = data as unknown as MySubscription;
  const plan = raw.plan as MySubscription["plan"] & Record<string, unknown>;
  return {
    ...raw,
    plan: {
      ...plan,
      price_monthly_sar: num(plan.price_monthly_sar),
      price_yearly_sar: num(plan.price_yearly_sar),
      seats: num(plan.seats),
    },
  };
}

export async function fetchBillingHistory(org: string | null): Promise<BillingEvent[]> {
  const { data, error } = await (await client()).rpc("billing_history", { _org: org });
  fail(error);
  return ((data ?? []) as unknown as BillingEvent[]).map((e) => ({
    ...e,
    amount_sar: Number(e.amount_sar),
    vat_sar: Number(e.vat_sar),
    total_sar: Number(e.total_sar),
  }));
}

/** Simulated checkout (C4): no payment provider, no card data; the server computes VAT and writes the invoice. */
export async function simulateCheckout(plan: string, interval: PlanInterval, org: string | null) {
  const { data, error } = await (
    await client()
  ).rpc("simulate_checkout", { _plan: plan, _interval: interval, _org: org });
  fail(error);
  return data as unknown as { subscription: Record<string, unknown>; invoice: BillingEvent };
}

export async function simulateCancel(org: string | null) {
  const { error } = await (await client()).rpc("simulate_cancel", { _org: org });
  fail(error);
}

export async function simulateResume(org: string | null) {
  const { error } = await (await client()).rpc("simulate_resume", { _org: org });
  fail(error);
}

/** Workspace key for caches: the organisation id, or "personal". */
export const billingKey = (org: string | null) => ["billing", org ?? "personal"] as const;

export function useMySubscription(org: string | null, enabled = true) {
  return useQuery({
    queryKey: [...billingKey(org), "subscription"],
    queryFn: () => fetchMySubscription(org),
    enabled,
    staleTime: 30_000,
  });
}

export function useBillingHistory(org: string | null, enabled: boolean) {
  return useQuery({
    queryKey: [...billingKey(org), "history"],
    queryFn: () => fetchBillingHistory(org),
    enabled,
  });
}

/** VAT and total of a price (SAR, 2 decimals), mirroring simulate_checkout. */
export function withVat(amount: number) {
  const vat = Math.round(amount * VAT_RATE * 100) / 100;
  return { amount, vat, total: Math.round((amount + vat) * 100) / 100 };
}
