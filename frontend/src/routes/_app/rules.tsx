import { createFileRoute } from "@tanstack/react-router";
import { RulebookPage } from "@/features/rulebook/RulebookPage";

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

// One route, three rulebooks (public, individual, organisation), chosen from the session and active workspace.
// `q` pre-fills the search; `rule` opens a rule by its code (shareable).
export const Route = createFileRoute("/_app/rules")({
  validateSearch: (search: Record<string, unknown>): { q?: string; rule?: string } => ({
    q: str(search["q"]),
    rule: str(search["rule"]),
  }),
  component: RulebookPage,
});
