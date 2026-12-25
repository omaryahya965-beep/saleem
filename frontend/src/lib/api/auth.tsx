import type { Session, User } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { restoreCacheFor } from "@/lib/cachePersist";
import { afterFirstScreen } from "@/lib/prerender";
type Client = (typeof import("@/lib/supabase"))["supabase"];
// Loaded lazily so the first paint never waits for the Supabase client bundle.
let clientPromise: Promise<Client> | null = null;
let clientLoaded: (c: Client) => void = () => {};
/** Resolves when the client has been loaded by anyone (the provider subscribes to auth changes then). */
const clientReady = new Promise<Client>((r) => (clientLoaded = r));
const sb = () =>
  (clientPromise ??= import("@/lib/supabase").then((m) => {
    clientLoaded(m.supabase);
    return m.supabase;
  }));

/**
 * PERF: whether this browser may hold a Supabase session, or is coming back from an auth link (tokens or a code in the
 * URL). When it cannot, "signed out" is known without downloading the Supabase client (≈ 53 KB gzip), so /login and
 * the public pages render without it. Unknown (storage blocked): assume it may, and load the client as before.
 */
export function mayHaveSession(): boolean {
  try {
    const { hash, search } = window.location;
    if (/access_token|refresh_token|token_hash|error_description|[?&]code=/.test(search + hash))
      return true;
    for (let i = 0; i < localStorage.length; i++)
      if (/^sb-.+-auth-token/.test(localStorage.key(i) ?? "")) return true;
    return false;
  } catch {
    return true;
  }
}

/**
 * One-click demo (all nine roles). No credential is in the client: the `demo-login` edge function (enabled only by
 * the SERVER secret DEMO_MODE=true in a demo environment) returns a one-time token that is exchanged for a session.
 * VITE_DEMO_LOGIN only shows the UI; it is not a secret and grants nothing by itself.
 */
// Opt-in: default to enabled unless explicitly set to false.
export const DEMO_LOGINS = import.meta.env["VITE_DEMO_LOGIN"] !== "false";
export const ESSENTIAL_PERSONAS = ["admin", "creator", "reviewer", "external_uploader"] as const;

export const ADVANCED_PERSONAS = [
  "owner",
  "compliance_lead",
  "legal",
  "external_reviewer",
  "viewer",
] as const;

export const DEMO_PERSONAS = [...ESSENTIAL_PERSONAS, ...ADVANCED_PERSONAS] as const;
export type DemoPersona = (typeof DEMO_PERSONAS)[number];

/** D211: the individual / content-creator demo — a personal workspace only (no organisation, no role). */
export const INDIVIDUAL_DEMO = "individual" as const;

/**
 * D253: run demo-login in the database's region. By default a function runs near the visitor, and each of its
 * database calls then crosses the world (measured on the hosted project in Sydney: about 2 s per login,
 * 0.6 s when pinned). Unset (local stacks): no region is named, unchanged behaviour.
 */
const FUNCTIONS_REGION = import.meta.env.VITE_SUPABASE_FUNCTIONS_REGION?.trim() || undefined;

/**
 * Auth keeps ONE pending one-time token per account, so when several visitors enter the same demo role within the same
 * half second, each new token cancels the previous one and all but the last got an error (measured: 4 of 5). A
 * cancelled token is not a refusal: ask for a new one after a short random pause, so simultaneous visitors spread out.
 */
const DEMO_ATTEMPTS = 5;

export async function signInAsPersona(
  persona: DemoPersona | typeof INDIVIDUAL_DEMO,
): Promise<DemoHome | undefined> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await demoSignIn(persona);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== "otp_expired" || attempt === DEMO_ATTEMPTS) throw e;
      await new Promise((r) => setTimeout(r, Math.random() * 600 * attempt));
    }
  }
}

/**
 * Where a demo role works, written on its account by demo-login. Only a head start: the dashboard can ask for that
 * organisation's data together with the memberships instead of after them. The memberships decide what is shown, and
 * the server checks every read, so a missing or outdated note costs a round trip and nothing else.
 */
export interface DemoHome {
  org: string;
  role: string;
}

const BASE = import.meta.env.VITE_SUPABASE_URL || "http://127.0.0.1:54321";
const DEMO_LOGIN_URL = `${BASE}/functions/v1/demo-login${
  FUNCTIONS_REGION ? `?forceFunctionRegion=${encodeURIComponent(FUNCTIONS_REGION)}` : ""
}`;

let woken = false;
/**
 * PERF: after a quiet while, the first request to the sign-in function and to the auth service each takes about a second
 * longer (measured in production, 2026-12-25: 1.37 s, then 0.4 s). A visitor who opens the sign-in page sends that first
 * request while still reading, not after pressing the button. Once per page load, only for a visitor who is there: it
 * starts no session, reads nothing and does not count towards any demo limit (the function answers OPTIONS at once).
 */
export function wakeSignIn() {
  if (woken) return;
  woken = true;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
  void fetch(DEMO_LOGIN_URL, { method: "OPTIONS" }).catch(() => {});
  // The publishable key is public; in the address it saves the browser a permission request.
  void fetch(`${BASE}/auth/v1/settings?apikey=${encodeURIComponent(key)}`).catch(() => {});
}

/**
 * PERF: a plain request, without the headers the Supabase client adds. They carry nothing here (the function is public by
 * design, its URL names the region), but with them the browser first asks permission, and for functions that question
 * goes all the way to the database's region: a whole round trip, about 0.35 s, before every demo sign-in.
 */
async function requestDemoToken(persona: DemoPersona | typeof INDIVIDUAL_DEMO): Promise<string> {
  const res = await fetch(DEMO_LOGIN_URL, {
    method: "POST",
    body: JSON.stringify({ persona }), // a string is sent as text/plain: no permission request
  });
  const data = (await res.json().catch(() => null)) as {
    token_hash?: string;
    error?: string;
  } | null;
  if (!res.ok || !data?.token_hash) throw new Error(data?.error ?? "demo_failed");
  return data.token_hash;
}

async function demoSignIn(
  persona: DemoPersona | typeof INDIVIDUAL_DEMO,
): Promise<DemoHome | undefined> {
  const [client, token_hash] = await Promise.all([sb(), requestDemoToken(persona)]);
  const { data: signedIn, error: otpErr } = await client.auth.verifyOtp({
    type: "magiclink",
    token_hash,
  });
  if (otpErr) throw otpErr;
  const home = signedIn?.user?.app_metadata?.["demo_home"] as Partial<DemoHome> | undefined;
  return home?.org && home.role ? { org: home.org, role: home.role } : undefined;
}

interface AuthState {
  session: Session | null;
  user: User | null;
  /** False until the persisted session has been read. */
  ready: boolean;
}

const AuthContext = createContext<AuthState>({ session: null, user: null, ready: false });

/** Resolves once the persisted session is known — used by route guards. */
export async function getSession(): Promise<Session | null> {
  if (!clientPromise && !mayHaveSession()) return null;
  const { data } = await (await sb()).auth.getSession();
  if (data.session) restoreCacheFor(data.session.user.id);
  return data.session;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() =>
    // Signed out for sure (no stored session): ready at once, without waiting for the client.
    mayHaveSession()
      ? { session: null, user: null, ready: false }
      : { session: null, user: null, ready: true },
  );
  useEffect(() => {
    let unsubscribe = () => {};
    let alive = true;
    // Same session (e.g. still signed out once the client arrives): keep the state object, so nothing re-renders.
    const apply = (session: Session | null) => {
      if (session) restoreCacheFor(session.user.id);
      setState((prev) =>
        prev.ready && prev.session === session
          ? prev
          : { session, user: session?.user ?? null, ready: true },
      );
    };
    // Subscribe as soon as the client is loaded, by this provider or by a sign-in (which loads it first).
    void clientReady.then((client) => {
      if (!alive) return;
      void client.auth.getSession().then(({ data }) => {
        if (alive) apply(data.session);
      });
      const { data } = client.auth.onAuthStateChange((_event, session) => apply(session));
      unsubscribe = () => data.subscription.unsubscribe();
    });
    // A possible session: load the client now. Signed out: load it once the first screen is there and the browser is
    // idle (sign-in is then instant), off the first paint's critical path.
    let cancelIdle = () => {};
    if (mayHaveSession()) void sb();
    else cancelIdle = afterFirstScreen(() => void sb());
    return () => {
      alive = false;
      cancelIdle();
      unsubscribe();
    };
  }, []);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export type AuthErrorKey =
  | "invalidCredentials"
  | "emailNotConfirmed"
  | "userExists"
  | "weakPassword"
  | "rateLimited"
  | "demoUnavailable"
  | "generic";

/** Maps Supabase auth errors to translatable keys (never show raw server text). */
export function authErrorKey(err: unknown): AuthErrorKey {
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  if (msg.includes("invalid login")) return "invalidCredentials";
  if (msg.includes("not confirmed")) return "emailNotConfirmed";
  if (msg.includes("already registered") || msg.includes("already been registered"))
    return "userExists";
  if (msg.includes("password")) return "weakPassword";
  if (msg.includes("rate") || msg.includes("too many")) return "rateLimited";
  return "generic";
}

export async function signIn(email: string, password: string) {
  const { error } = await (await sb()).auth.signInWithPassword({ email, password });
  if (error) throw error;
}

/** How the new user means to use SALEEM (D211). Stored as a preference only: it grants nothing. */
export type AccountIntent = "personal" | "organization";

export async function signUp(
  email: string,
  password: string,
  displayName: string,
  intent: AccountIntent = "personal",
  /** D238: the plan chosen on /pricing; kept in the metadata so onboarding can offer it (never a charge). */
  requestedPlan?: string,
) {
  const { data, error } = await (
    await sb()
  ).auth.signUp({
    email,
    password,
    options: {
      data: {
        display_name: displayName,
        account_intent: intent,
        ...(requestedPlan ? { requested_plan: requestedPlan } : {}),
      },
      emailRedirectTo: `${window.location.origin}/welcome`,
    },
  });
  if (error) throw error;
  return { needsConfirmation: !data.session };
}

export async function sendPasswordReset(email: string) {
  const { error } = await (
    await sb()
  ).auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw error;
}

export async function updatePassword(password: string) {
  const { error } = await (await sb()).auth.updateUser({ password });
  if (error) throw error;
}

/**
 * Ends the session. A demo role is one account shared by every visitor, so leaving it ends this browser's session only:
 * the default ("global") signed out everybody else who was using the same role. Other accounts are unchanged.
 */
export async function signOut() {
  const { auth } = await sb();
  const { data } = await auth.getSession();
  const demo = data.session?.user.app_metadata?.["demo"] === true;
  await auth.signOut(demo ? { scope: "local" } : undefined);
  // Files kept for unfinished uploads belong to the account that leaves.
  const [{ dropAllFiles }, { forgetOriginals }] = await Promise.all([
    import("./keptFiles"),
    import("./originals"),
  ]);
  forgetOriginals();
  await dropAllFiles();
}
