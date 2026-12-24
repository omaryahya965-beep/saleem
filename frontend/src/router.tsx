import { MutationCache, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { classifyError } from "@/lib/api/errors";
import { dictionaryReadyFor } from "@/i18n";
import { invalidateWorkState } from "@/lib/api/workState";
import { mayHaveSession } from "@/lib/api/auth";
import { hasPublicFrame, loadAppFrame } from "@/components/layout/siteFrame";
import { dropPersistedCache, persistCacheOf } from "@/lib/cachePersist";
import { watchReturning } from "@/lib/firstPaint";
import { routeTree } from "./routeTree.gen";

// PERF: a signed-in page never renders before the app part of the Arabic dictionary is there (public pages need only
// the eager part, see i18n/split.ts). A root loader runs on every navigation in parallel with the route's own code and
// data, and the new page commits only when all of them are done; it waits only on the first visit to an app page,
// and only if the idle prefetch has not finished yet. An existing root loader keeps running and returns its data.
type RootLoader = (ctx: { location: { pathname: string } }) => unknown;
const rootOptions = routeTree.options as { loader?: RootLoader };
const rootLoader = rootOptions.loader;
rootOptions.loader = async (ctx) => {
  const { pathname } = ctx.location;
  const [, data] = await Promise.all([
    dictionaryReadyFor(pathname),
    rootLoader?.(ctx),
    // The app's frame, beside the page's own code.
    hasPublicFrame(pathname, mayHaveSession()) || loadAppFrame(),
  ]);
  return data;
};

/**
 * `clear()` is what the app calls when the signed-in user changes (sign-out, demo account switch). The stock version
 * removes every query and silently cancels the ones in flight, so a screen that is already asking for the NEW user's
 * data stays on its skeleton forever (measured: the dashboard never loaded after a demo account switch). This one
 * keeps the same guarantee (no cached result of the previous user survives) without that trap: queries nobody shows
 * are removed, queries on screen are emptied and fetched again with the current session.
 */
class AppQueryClient extends QueryClient {
  override clear(): void {
    dropPersistedCache();
    this.removeQueries({ type: "inactive" });
    void this.resetQueries({ type: "active" });
    this.getMutationCache().clear();
  }
}

export const getRouter = () => {
  const queryClient: AppQueryClient = new AppQueryClient({
    // QA-PERF: any successful change marks lists, counters and dashboards stale (lib/api/workState.ts), so no screen
    // has to remember which counters its action moves. Screens still refresh their own details as before.
    mutationCache: new MutationCache({ onSuccess: () => invalidateWorkState(queryClient) }),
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
        // QA-PERF: kept for 30 min (default 5), so coming back to a page after a while shows it at once and refreshes
        // it behind (staleTime above still decides when the server is asked again).
        gcTime: 30 * 60_000,
      },
    },
  });

  persistCacheOf(queryClient);

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    defaultPreload: "intent",
    // A page that fails shows its error (with retry) inside the app: with only the root's, the menu disappeared too.
    defaultErrorComponent: routeTree.options.errorComponent || undefined,
  });
  watchReturning(router.history);
  return router;
};

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
