import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/AuthPages";
import { getSession } from "@/lib/api/auth";
import { PLAN_ID_RE, safeRedirect } from "@/features/pricing/planModel";

type Search = {
  redirect?: string;
  demo?: "open" | "organization" | "individual";
  /** ENTRY (§8): a paid plan chosen on /pricing; after sign-in the user lands on its order summary. */
  plan?: string;
  interval?: "month" | "year";
};

export const Route = createFileRoute("/_app/login")({
  // Signed in already: a paid-plan entry goes straight to the order summary, anything else to the dashboard.
  beforeLoad: async ({ search }) => {
    if (!(await getSession())) return;
    if (search.plan)
      throw redirect({
        to: "/billing",
        search: { plan: search.plan, interval: search.interval ?? "month" },
      });
    throw redirect({ to: "/dashboard" });
  },
  // D238: ?demo=open|organization|individual opens the demo picker («جرّب العرض» on the public site).
  // ?redirect= is in-app only: absolute and protocol-relative targets (//host) are dropped.
  validateSearch: (s: Record<string, unknown>): Search => ({
    redirect: safeRedirect(s["redirect"]),
    demo:
      s["demo"] === "open" || s["demo"] === "organization" || s["demo"] === "individual"
        ? s["demo"]
        : undefined,
    plan: typeof s["plan"] === "string" && PLAN_ID_RE.test(s["plan"]) ? s["plan"] : undefined,
    interval: s["interval"] === "year" || s["interval"] === "month" ? s["interval"] : undefined,
  }),
  component: LoginPage,
});
