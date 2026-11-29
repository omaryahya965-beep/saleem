import { createFileRoute } from "@tanstack/react-router";

// /rules/$code: the stable deep link of one rule (lib/rules/links.ts `ruleHref`). The parent /rules route renders the
// rulebook and opens this rule's detail from the URL, so list and detail share one page (no remount when moving
// between rules) in all three contexts. `?v=<rulebook version id>` shows the rule as a historic report used it.
export const Route = createFileRoute("/_app/rules/$code")({
  component: () => null,
});
