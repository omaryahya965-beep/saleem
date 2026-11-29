import { createFileRoute } from "@tanstack/react-router";
import { WelcomePage } from "@/features/auth/WelcomePage";
import { requireAuth } from "@/lib/guards";
import { PLAN_ID_RE } from "@/features/pricing/planModel";

// ENTRY (§8): ?plan=&interval= from a paid-plan sign-up: after the workspace is ready, continue to its order summary.
export const Route = createFileRoute("/_app/welcome")({
  beforeLoad: requireAuth,
  validateSearch: (s: Record<string, unknown>): { plan?: string; interval?: "month" | "year" } => ({
    plan: typeof s["plan"] === "string" && PLAN_ID_RE.test(s["plan"]) ? s["plan"] : undefined,
    interval: s["interval"] === "year" || s["interval"] === "month" ? s["interval"] : undefined,
  }),
  component: WelcomePage,
});
