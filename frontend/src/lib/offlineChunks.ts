// A page's code is downloaded when it is first opened. When that download fails, the router reloads the site once, which
// is right after a new deployment (the old files are gone) but not while the connection is down: the reload lands on the
// browser's own error page and the app is lost. Offline, the reload is marked as already done, so the page shows its error
// with a retry button inside the app; back online (or on the next page load) the mark is removed, so a later deployment
// still reloads.
const RELOADED = "tanstack_router_reload:"; // the router's own mark (@tanstack/react-router lazyRouteComponent)

const OURS = "offline"; // the router writes "1"; its marks stay, or a missing file would reload for ever

export function keepAppWhenOffline(): void {
  const unmark = () => {
    try {
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith(RELOADED) && sessionStorage.getItem(key) === OURS)
          sessionStorage.removeItem(key);
    } catch {
      /* storage unavailable: nothing was marked */
    }
  };
  if (navigator.onLine) unmark();
  window.addEventListener("vite:preloadError", (event) => {
    if (navigator.onLine) return;
    const key = RELOADED + (event as Event & { payload?: Error }).payload?.message;
    try {
      if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, OURS);
    } catch {
      /* storage unavailable: the router does not reload then either */
    }
  });
  window.addEventListener("online", unmark);
}
