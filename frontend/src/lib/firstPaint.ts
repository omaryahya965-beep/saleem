// Large content after the page itself: the screen reacts first, the content follows right behind (QA-PERF, slow phones).
import { useDeferredValue, useState } from "react";
import type { RouterHistory } from "@tanstack/react-router";

/** Going back, going forward or reloading: the reader returns to a place further down the page. */
let returning = (() => {
  const entry =
    typeof performance === "undefined"
      ? undefined
      : (performance.getEntriesByType?.("navigation")[0] as
          PerformanceNavigationTiming | undefined);
  return entry?.type === "reload" || entry?.type === "back_forward";
})();

export function watchReturning(history: RouterHistory) {
  history.subscribe(({ action }) => {
    returning = ["BACK", "FORWARD", "GO"].includes(action.type);
  });
}

/**
 * `useDeferredValue` that starts with `first` (light) on a new visit. On a return the whole content is there at once:
 * the scroll position can only be restored on a page that already has its full height.
 */
export function useAfterFirstPaint<T>(value: T, first: T): T {
  const [atOnce] = useState(returning);
  return useDeferredValue(value, atOnce ? value : first);
}
