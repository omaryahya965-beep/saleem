import { createFileRoute } from "@tanstack/react-router";
import { SignupPage } from "@/features/auth/AuthPages";
import { redirectIfAuthed } from "@/lib/guards";

// D238: ?plan=<plan id> (from /pricing) is kept in the sign-up metadata; ?intent=business preselects a company account.
export const Route = createFileRoute("/_app/signup")({
  beforeLoad: redirectIfAuthed,
  validateSearch: (
    s: Record<string, unknown>,
  ): { plan?: string; intent?: "business" | "personal" } => ({
    plan: typeof s["plan"] === "string" && /^[a-z_]{2,32}$/.test(s["plan"]) ? s["plan"] : undefined,
    intent: s["intent"] === "business" || s["intent"] === "personal" ? s["intent"] : undefined,
  }),
  component: SignupPage,
});
