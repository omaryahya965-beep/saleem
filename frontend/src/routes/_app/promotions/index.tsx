import { createFileRoute } from "@tanstack/react-router";
import { warmRoute } from "@/lib/warmRoute";
import { PromotionsListPage } from "@/features/promotions/PromotionsListPage";
import { requireAuth } from "@/lib/guards";

export const Route = createFileRoute("/_app/promotions/")({
  beforeLoad: requireAuth,
  validateSearch: (s: Record<string, unknown>): { status?: string } => ({
    status: typeof s["status"] === "string" ? s["status"] : undefined,
  }),
  loader: warmRoute,
  component: PromotionsListPage,
});
