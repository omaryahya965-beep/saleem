import { createFileRoute } from "@tanstack/react-router";
import { warmRoute } from "@/lib/warmRoute";
import { AuditPage } from "@/features/review/AuditPage";
import { requireAuth } from "@/lib/guards";

export const Route = createFileRoute("/_app/audit")({
  beforeLoad: requireAuth,
  loader: warmRoute,
  component: AuditPage,
});
