import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const IS_DEMO_MODE = import.meta.env.VITE_DEMO_MODE === "true";

// Opens the connection while the browser is idle (this file is loaded after the first screen on public pages): the first
// request of a sign-in then skips the name lookup and the TLS handshake.
if (url && typeof document !== "undefined") {
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.crossOrigin = "anonymous";
  link.href = url;
  document.head.append(link);
}

export const supabase = createClient<Database>(
  url || "http://127.0.0.1:54321",
  key || "missing-publishable-key",
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);
