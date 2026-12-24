// Subscription catalogue (C4, D231): read-only access to the public plans for the pricing pages. Checkout, the
// current subscription and billing history belong to the account pages (later wave).
// `plan_catalog()` is granted to anon.
// The Supabase client is imported lazily so the public pages never wait for it on first paint.
import { useQuery } from "@tanstack/react-query";
import type { TKey } from "@/i18n";
import { builtData } from "@/lib/prerender";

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

const toPlans = (rows: unknown): Plan[] =>
  ((rows as Record<string, unknown>[] | null) ?? [])
    .map(toPlan)
    .filter((p): p is Plan => p !== null)
    .sort((a, b) => a.sort - b.sort);

export async function fetchPlanCatalog(): Promise<Plan[]> {
  const { supabase } = await import("@/lib/supabase");
  const { data, error } = await supabase.rpc("plan_catalog");
  if (error) throw new Error(error.message);
  return toPlans(data);
}

/** Public plans, ordered. Reference data: cached for the session. */
export function usePlanCatalog(enabled = true) {
  return useQuery({
    queryKey: ["plan-catalog"],
    queryFn: fetchPlanCatalog,
    enabled,
    staleTime: 30 * 60_000,
    retry: 1,
    // The plans in the page's HTML (only prerendered pages have them) until the current ones arrive.
    initialData: () => {
      const rows = builtData("plan_catalog");
      return Array.isArray(rows) && rows.length ? toPlans(rows) : undefined;
    },
    initialDataUpdatedAt: 0,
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
    /** Active internal members (external partners never take a seat). */
    seats_used: number;
    /** Open internal invitations; each reserves a seat (0 in demo sandboxes). Server ≥ 20261130110000. */
    seats_reserved?: number;
    /** Limit for NEW seats: the plan's, or the smaller scheduled plan's while a downgrade is pending; null = no cap. */
    seat_limit?: number | null;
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
/** A billing RPC error with the server's code:… and its DETAIL (seat numbers), when present. */
export class BillingError extends Error {
  constructor(
    message: string,
    readonly details: string | null = null,
  ) {
    super(message);
  }
}
const fail = (e: { message: string; details?: string | null } | null) => {
  if (e) throw new BillingError(e.message, e.details ?? null);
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

/** Monthly equivalent of a price (yearly ÷ 12, rounded to whole riyals), for "≈ N a month" hints. */
export function monthlyEquivalent(plan: Plan, interval: PlanInterval): number | null {
  const p = planPrice(plan, interval);
  if (p === null) return null;
  return interval === "year" ? Math.round(p / 12) : p;
}

/** What simulate_checkout will do with this choice (mirrors the server's rules, 20261130110000). */
export type PlanChange = "current" | "checkout" | "upgrade" | "downgrade" | "contact";

export function planChangeKind(
  sub: MySubscription,
  target: Plan,
  interval: PlanInterval,
): PlanChange {
  if (target.contact_sales) return "contact";
  const s = sub.subscription;
  const live = s && (s.status === "active" || s.status === "trialing" || s.status === "past_due");
  const curInterval = s?.interval ?? "month";
  if (live && target.id === sub.plan.id && interval === curInterval && s!.status !== "trialing")
    return "current";
  const price = planPrice(target, interval) ?? 0;
  // Free (nothing to pay): a scheduled downgrade from a paid plan; without a live subscription it is where you are.
  if (price === 0) return live ? "downgrade" : "current";
  if (!live || s!.status === "trialing") return "checkout";
  const curMonthly = sub.plan.price_monthly_sar ?? 0;
  const tgtMonthly = target.price_monthly_sar ?? 0;
  if (tgtMonthly > curMonthly) return "upgrade";
  if (tgtMonthly === curMonthly && interval === "year" && curInterval === "month") return "upgrade";
  return "downgrade";
}

/** Amount due now for a change (SAR excl. VAT): downgrades are scheduled and cost nothing now. */
export function amountDueNow(change: PlanChange, target: Plan, interval: PlanInterval): number {
  return change === "checkout" || change === "upgrade" ? (planPrice(target, interval) ?? 0) : 0;
}

/** Members over a plan's seats (0 when it fits or the plan has no cap). Mirrors code:seats_over_limit. */
export function seatsOver(seatsUsed: number, target: Pick<Plan, "seats">): number {
  return target.seats === null ? 0 : Math.max(0, seatsUsed - target.seats);
}

/** The server's code:… of a billing / membership error, or "generic". */
export function billingErrorCode(e: unknown): string {
  const m = String((e as { message?: string })?.message ?? "");
  const hit = /code:([a-z_]+)/.exec(m);
  if (hit) return hit[1]!;
  if (/forbidden|permission denied/.test(m)) return "forbidden";
  return "generic";
}

/** Seat numbers from a code:seat_limit / code:seats_over_limit error DETAIL ({used, reserved?, limit}). */
export function seatDetail(e: unknown): { used: number; reserved: number; limit: number } | null {
  const d = (e as { details?: string | null })?.details;
  if (!d) return null;
  try {
    const j = JSON.parse(d) as Record<string, unknown>;
    if (typeof j["used"] !== "number" || typeof j["limit"] !== "number") return null;
    return {
      used: j["used"] as number,
      reserved: Number(j["reserved"] ?? 0),
      limit: j["limit"] as number,
    };
  } catch {
    return null;
  }
}

const KNOWN_ERRORS = [
  "forbidden",
  "seat_limit",
  "seats_over_limit",
  "already_on_plan",
  "contact_sales",
  "plan_audience",
  "plan_not_available",
  "nothing_to_resume",
  "already_canceled",
  "no_subscription",
] as const;

/** The message for a billing/membership error (server code:…), with seat numbers when the server sent them. */
export function billingErrorMessage(
  e: unknown,
  t: (k: TKey, p?: Record<string, string | number>) => string,
): string {
  const code = billingErrorCode(e);
  const seats = code === "seat_limit" ? seatDetail(e) : null;
  if (seats) return t("billing.errors.seat_limit_detail", seats);
  return (KNOWN_ERRORS as readonly string[]).includes(code)
    ? t(`billing.errors.${code as (typeof KNOWN_ERRORS)[number]}`)
    : t("billing.errors.generic");
}
