import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { classifyError } from "@/lib/api/errors";
import { RoutePending } from "@/components/feedback/RoutePending";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Don't retry definitive answers (missing rows, RLS denials); retry transient failures twice.
        // (classified: only network and server errors are worth retrying; 4xx, RLS and schema errors are not).
        retry: (count, err) => ["network", "server"].includes(classifyError(err)) && count < 2,
        refetchOnWindowFocus: false,
        // D242 (performance): data stays fresh for 30 s, so going back to a page is instant instead of refetching
        // every query (the baseline refetched ~21 requests on each dashboard revisit). Mutations still invalidate
        // what they change, live screens poll (refetchInterval), and the cache is cleared when the user changes.
        staleTime: 30_000,
      },
    },
  });

  return createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    defaultPreload: "intent",
  });
};

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
