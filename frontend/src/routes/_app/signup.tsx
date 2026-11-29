import { createFileRoute, redirect } from "@tanstack/react-router";
import { SignupPage } from "@/features/auth/AuthPages";
import { getSession } from "@/lib/api/auth";
import { PLAN_ID_RE } from "@/features/pricing/planModel";

type Search = { plan?: string; intent?: "business" | "personal"; interval?: "month" | "year" };

// D238 / ENTRY (§8): ?plan=<plan id>&interval= (a paid plan from /pricing) is kept in the sign-up metadata and carried
// through /welcome to the order summary; ?intent=business preselects a company account.
export const Route = createFileRoute("/_app/signup")({
  beforeLoad: async ({ search }) => {
    if (!(await getSession())) return;
    if (search.plan)
      throw redirect({
        to: "/billing",
        search: { plan: search.plan, interval: search.interval ?? "month" },
      });
    throw redirect({ to: "/dashboard" });
  },
  validateSearch: (s: Record<string, unknown>): Search => ({
    plan: typeof s["plan"] === "string" && PLAN_ID_RE.test(s["plan"]) ? s["plan"] : undefined,
    intent: s["intent"] === "business" || s["intent"] === "personal" ? s["intent"] : undefined,
    interval: s["interval"] === "year" || s["interval"] === "month" ? s["interval"] : undefined,
  }),
  component: SignupPage,
});
