import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/features/auth/AuthPages";
import { redirectIfAuthed } from "@/lib/guards";

export const Route = createFileRoute("/_app/login")({
  beforeLoad: redirectIfAuthed,
  // D238: ?demo=open|organization|individual opens the demo picker («جرّب العرض» on the public site).
  validateSearch: (
    s: Record<string, unknown>,
  ): { redirect?: string; demo?: "open" | "organization" | "individual" } => ({
    redirect:
      typeof s["redirect"] === "string" &&
      s["redirect"].startsWith("/") &&
      !s["redirect"].startsWith("//")
        ? s["redirect"]
        : undefined,
    demo:
      s["demo"] === "open" || s["demo"] === "organization" || s["demo"] === "individual"
        ? s["demo"]
        : undefined,
  }),
  component: LoginPage,
});
