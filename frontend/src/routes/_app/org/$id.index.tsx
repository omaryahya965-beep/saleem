import { createFileRoute } from "@tanstack/react-router";
import { warmRoute } from "@/lib/warmRoute";
import { OrgPage } from "@/features/org/OrgPages";
import { requireAuth } from "@/lib/guards";

export const Route = createFileRoute("/_app/org/$id/")({
  beforeLoad: requireAuth,
  loader: warmRoute,
  component: function OrgRoute() {
    const { id } = Route.useParams();
    return <OrgPage key={id} id={id} />;
  },
});
