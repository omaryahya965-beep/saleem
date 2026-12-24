import { createFileRoute } from "@tanstack/react-router";
import { warmRoute } from "@/lib/warmRoute";
import { QueuePage } from "@/features/review/QueuePage";
import { requireAuth } from "@/lib/guards";

export const Route = createFileRoute("/_app/queue")({
  beforeLoad: requireAuth,
  loader: warmRoute,
  component: QueuePage,
});
