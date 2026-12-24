import { createFileRoute } from "@tanstack/react-router";
import { warmRoute } from "@/lib/warmRoute";
import { RulebookPage } from "@/features/rulebook/RulebookPage";
import { normalizeVersionId } from "@/lib/rules/links";

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

// One route, three rulebooks (public, individual, organisation), chosen from the session and active workspace.
// `q` pre-fills the search, `cat` / `auth` pick a category / authority. A rule opens at its own stable URL
// /rules/$code (child route, lib/rules/links.ts); the older `?rule=CODE` form is still accepted and redirected there.
export interface RulesSearch {
  q?: string;
  cat?: string;
  auth?: string;
  rule?: string;
  v?: string;
}

export const Route = createFileRoute("/_app/rules")({
  validateSearch: (search: Record<string, unknown>): RulesSearch => ({
    q: str(search["q"]),
    cat: str(search["cat"]),
    auth: str(search["auth"]),
    rule: str(search["rule"]),
    v: normalizeVersionId(search["v"]),
  }),
  loader: warmRoute,
  component: RulebookPage,
});
