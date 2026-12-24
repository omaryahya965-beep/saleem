// A thin line at the top while a clicked page is still downloading. The router keeps the old page on screen until the new
// one is ready (its pending component never shows between sibling routes: they share one already revealed Suspense
// boundary), so on a slow connection a click used to change nothing visible for seconds.
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n";

/** Quick navigations finish before this, so the line never flickers. */
const DELAY = 150;

export function NavProgress() {
  const { t } = useI18n();
  const busy = useRouterState({
    select: (s) => s.isLoading && s.resolvedLocation?.pathname !== s.location.pathname,
  });
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setShown(true), DELAY);
    return () => {
      clearTimeout(timer);
      setShown(false);
    };
  }, [busy]);
  if (!shown) return null;
  return (
    <div
      role="progressbar"
      aria-label={t("common.loading")}
      data-testid="nav-progress"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden bg-primary/20"
    >
      <div className="h-full w-2/5 animate-[nav-progress_1.1s_ease-in-out_infinite] bg-primary" />
    </div>
  );
}
