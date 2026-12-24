import { Outlet, createFileRoute } from "@tanstack/react-router";
import { NavProgress } from "@/components/layout/NavProgress";
import { SiteShell } from "@/components/layout/SiteShell";

export const Route = createFileRoute("/_app")({
  component: () => (
    <>
      <NavProgress />
      <SiteShell>
        <Outlet />
      </SiteShell>
    </>
  ),
});
