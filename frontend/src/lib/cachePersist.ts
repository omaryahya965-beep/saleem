// QA-PERF: a page refresh keeps what the reader was looking at. A small allow-list of queries is kept in
// sessionStorage and put back when the same user's session has been confirmed, so the screen appears at once while
// every restored query is fetched again (restored data is always marked stale: a refresh never shows old data for longer
// than one round trip).
//
// Cache contract
// - Scope: this browser tab only (sessionStorage), one user id, one build of the app (the hashed chunk URL).
// - Read: only after getSession() returned a session for the same user id; anything else deletes the entry.
// - Expiry: 30 minutes, and always revalidated on use. Signed media URLs live 60 minutes, so none can be expired.
// - Sign-out, account switch, account deletion: AppQueryClient.clear() deletes it (router.tsx).
// - Workspace switch: queries are keyed by workspace and removed from memory; the next save drops them here too.
// - Never stored: reports, findings (so not the review queue, which quotes them), transcripts, comments, notifications,
//   invoices, API keys, anything not listed below.
import {
  dehydrate,
  hydrate,
  type DehydratedState,
  type Query,
  type QueryClient,
} from "@tanstack/react-query";

const KEY = "saleem.cache";
const MAX_AGE = 30 * 60_000;
const MAX_CHARS = 1_000_000;
const BUILD = import.meta.url;
/** First element of the query keys that may be stored: the shell and the home / list screens. */
const KEEP = new Set([
  "orgs",
  "my-memberships",
  "personal-workspace",
  "is-admin",
  "org-settings",
  "role-workload",
  "workspace-overview",
  "queue-badge",
  "promotions",
  "personal",
  "usage",
  "billing",
]);

interface Stored {
  user: string;
  build: string;
  at: number;
  state: DehydratedState;
}
/** The version cards are a Map, which JSON would silently turn into {}. */
const replacer = (_k: string, v: unknown) => (v instanceof Map ? { $map: [...v] } : v);
const reviver = (_k: string, v: unknown) =>
  v && typeof v === "object" && Array.isArray((v as { $map?: unknown }).$map)
    ? new Map((v as { $map: [unknown, unknown][] }).$map)
    : v;

const keep = (q: Query) =>
  KEEP.has(String(q.queryKey[0])) &&
  q.state.status === "success" &&
  // The plan and its usage (sidebar card, home), never the invoices.
  !(q.queryKey[0] === "billing" && q.queryKey[2] !== "subscription") &&
  // Search results and filtered lists are cheap to repeat and would only fill the storage.
  !(q.queryKey[0] === "promotions" && Object.keys((q.queryKey[1] as object) ?? {}).length > 0);

let client: QueryClient | null = null;
let user: string | null = null;
/** The user just changed and the previous user's queries may still be in memory: nothing is written until clear(). */
let switching = false;
let timer: ReturnType<typeof setTimeout> | undefined;

export function dropPersistedCache(): void {
  clearTimeout(timer);
  timer = undefined;
  // After a switch the memory now belongs to the new user; after a sign-out it belongs to nobody.
  if (switching) switching = false;
  else user = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: nothing was stored */
  }
}

function save(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!client || !user || switching) return;
  try {
    const state = dehydrate(client, {
      shouldDehydrateQuery: keep,
      shouldDehydrateMutation: () => false,
    });
    const text = JSON.stringify(
      { user, build: BUILD, at: Date.now(), state } satisfies Stored,
      replacer,
    );
    if (text.length <= MAX_CHARS) sessionStorage.setItem(KEY, text);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable or full: the page simply loads from the server */
  }
}

/** Called once with the app's query client (router.tsx). */
export function persistCacheOf(qc: QueryClient): void {
  client = qc;
  qc.getQueryCache().subscribe((e) => {
    if (!user || timer || e.type !== "updated" || e.action.type !== "success") return;
    if (KEEP.has(String(e.query.queryKey[0]))) timer = setTimeout(save, 1000);
  });
  if (typeof window !== "undefined") window.addEventListener("pagehide", save);
}

/** Called with the confirmed session's user (lib/api/auth.tsx), before any screen reads its data. */
export function restoreCacheFor(userId: string): void {
  if (!client || user === userId) return;
  switching = user !== null;
  user = userId;
  try {
    const text = sessionStorage.getItem(KEY);
    if (!text) return;
    const s = JSON.parse(text, reviver) as Stored;
    if (s.user !== userId || s.build !== BUILD || Date.now() - s.at > MAX_AGE) {
      sessionStorage.removeItem(KEY);
      return;
    }
    // Always stale: shown at once, then replaced by the server's answer.
    for (const q of s.state.queries) q.state.isInvalidated = true;
    hydrate(client, s.state);
  } catch {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
  }
}
