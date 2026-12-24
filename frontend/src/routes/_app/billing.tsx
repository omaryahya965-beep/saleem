import { createFileRoute } from "@tanstack/react-router";
import { warmRoute } from "@/lib/warmRoute";
import { BillingPage } from "@/features/billing/BillingPage";
import { requireAuth } from "@/lib/guards";

// D239: the active workspace's plan, usage, simulated checkout and billing history (?plan=&interval= from /pricing).
export const Route = createFileRoute("/_app/billing")({
  beforeLoad: requireAuth,
  validateSearch: (s: Record<string, unknown>): { plan?: string; interval?: "month" | "year" } => ({
    plan: typeof s["plan"] === "string" && /^[a-z_]{2,32}$/.test(s["plan"]) ? s["plan"] : undefined,
    interval: s["interval"] === "year" || s["interval"] === "month" ? s["interval"] : undefined,
  }),
  loader: warmRoute,
  component: BillingPage,
});
