import { createFileRoute } from "@tanstack/react-router";
import { warmRoute } from "@/lib/warmRoute";
import { DisclaimersPage } from "@/features/libraries/DisclaimersPage";
import { requireAuth } from "@/lib/guards";

export const Route = createFileRoute("/_app/disclaimers")({
  beforeLoad: requireAuth,
  loader: warmRoute,
  component: DisclaimersPage,
});
