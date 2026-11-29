import { createFileRoute } from "@tanstack/react-router";
import { PricingPage } from "@/features/pricing/PricingPage";

// D238: public pricing (plans from plan_catalog(); ?audience=business opens the company plans).
export const Route = createFileRoute("/_app/pricing")({
  validateSearch: (s: Record<string, unknown>): { audience?: "individual" | "business" } => ({
    audience:
      s["audience"] === "business" || s["audience"] === "individual" ? s["audience"] : undefined,
  }),
  component: PricingPage,
});
