// Removes the build-time prerendered snapshot (#prerender) as soon as the SPA has rendered real
// page content into <main>. MutationObserver callbacks run before the next paint, so the swap
// never shows both versions or an empty frame.
let resolveReady = () => {};
const firstScreen = new Promise<void>((resolve) => (resolveReady = resolve));
const markReady = () => {
  document.documentElement.setAttribute("data-app-ready", "");
  resolveReady();
};

/**
 * Background work for a signed-out visitor (the Supabase client, the signed-in wording): when the browser is idle AFTER
 * the first screen is there. QA-PERF: on a slow network the browser is also idle while it waits for that screen's own
 * scripts, so ~90 KB of later code used to compete with them. Returns a cancel function.
 */
export function afterFirstScreen(start: () => void): () => void {
  let cancel = () => {};
  let cancelled = false;
  void firstScreen.then(() => {
    if (cancelled) return;
    if (typeof requestIdleCallback === "function") {
      const h = requestIdleCallback(start, { timeout: 2000 });
      cancel = () => cancelIdleCallback(h);
    } else {
      const h = window.setTimeout(start, 200); // Safari
      cancel = () => window.clearTimeout(h);
    }
  });
  return () => {
    cancelled = true;
    cancel();
  };
}

/**
 * A public answer the build put into this page's HTML (scripts/prerender.mjs KEPT), so the app opens with the content
 * the visitor is already reading instead of empty cards. As old as the last deployment: use it as `initialData` with
 * `initialDataUpdatedAt: 0`, so the current answer is still asked for and replaces it.
 */
let built: Record<string, unknown> | undefined;
export function builtData(name: string): unknown {
  if (!built) {
    try {
      built = JSON.parse(document.getElementById("prerender-data")?.textContent || "{}") as Record<
        string,
        unknown
      >;
    } catch {
      built = {};
    }
  }
  return built[name];
}

export function handOffPrerender() {
  const snapshot = document.getElementById("prerender");
  const root = document.getElementById("root");
  if (!root) return markReady();
  const done = () => {
    if (root.querySelector("main#main > *")) {
      snapshot?.remove();
      observer.disconnect();
      markReady();
    }
  };
  const observer = new MutationObserver(done);
  observer.observe(root, { childList: true, subtree: true });
  // Safety net: never leave a stale snapshot around.
  setTimeout(() => {
    snapshot?.remove();
    observer.disconnect();
    markReady();
  }, 10_000);
}
