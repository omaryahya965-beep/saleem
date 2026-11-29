// Subscription catalogue (C4, D231): read-only access to the public plans for the pricing pages. Checkout, the
// current subscription and billing history belong to the account pages (later wave).
// `plan_catalog()` is granted to anon; the RPC is not in the generated types yet, hence the loose call.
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
  const rpc = supabase.rpc as unknown as (
    fn: string,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await rpc("plan_catalog");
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
