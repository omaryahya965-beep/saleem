// Route loader that starts a screen's data without waiting for it (lib/api/warm.ts). The data module is imported on
// demand, so the public pages do not carry it.
import type { QueryClient } from "@tanstack/react-query";

export function warmRoute({
  context,
  location,
  preload,
}: {
  context: { queryClient: QueryClient };
  location: { pathname: string; search: unknown };
  preload: boolean;
}): void {
  void import("@/lib/api/warm")
    .then((m) =>
      m.warm(
        context.queryClient,
        location.pathname,
        (location.search ?? {}) as Record<string, unknown>,
        preload,
      ),
    )
    // Only a head start: the screen asks for its own data and shows its own errors.
    .catch(() => {});
}
