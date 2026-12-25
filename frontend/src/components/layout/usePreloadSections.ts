// QA-PERF: once the home screen is up and the browser is idle, the first sections of the user's own navigation are
// loaded (code and data), so the first click on them shows content at once; then the rulebook (about 60 KB, kept for ten
// minutes), which the rulebook page and the first report opened both wait for. Only from the home screen, once per
// workspace, and never on a metered or very slow connection.
import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";

const SECTIONS = 3;
const SETTLE_MS = 500;
const RULEBOOK_MS = 2000;

export function usePreloadSections(paths: string[], workspace: string, onHome: boolean) {
  const router = useRouter();
  const list = paths.slice(0, SECTIONS).join(" ");
  useEffect(() => {
    if (!onHome || !list) return;
    const net = (
      navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
    ).connection;
    if (net?.saveData || /2g$/.test(net?.effectiveType ?? "")) return;
    const timer = setTimeout(() => {
      for (const to of list.split(" ")) void router.preloadRoute({ to: to as "/" }).catch(() => {});
    }, SETTLE_MS);
    const later = setTimeout(
      () => void router.preloadRoute({ to: "/rules" }).catch(() => {}),
      RULEBOOK_MS,
    );
    return () => {
      clearTimeout(timer);
      clearTimeout(later);
    };
  }, [router, list, workspace, onHome]);
}
