// One-click demo session broker. POST { persona } → { token_hash } that the client exchanges with
// supabase.auth.verifyOtp({ type: "magiclink", token_hash }) for a normal session. No password exists anywhere in the
// client: the demo users' passwords are random and never leave the seed.
//
// Refuses unless ALL hold:
//  - DEMO_MODE=true is set as a SERVER secret (never a VITE_ variable) in this (demo) environment;
//  - the persona is in the allow-list below (fixed emails under @demo.saleem.app);
//  - the user exists and EVERY one of its memberships is in a registered sandbox org (demo_sandbox_orgs), so a demo
//    login can never reach a real customer organisation, and the user is not a platform admin;
//  - the «individual» persona instead has NO membership at all and a personal workspace flagged is_demo (D211);
//  - the caller's IP (hashed) started fewer than DEMO_RATE_PER_HOUR sessions in the last hour (default 20).
// Every issued session is logged (demo_sessions + audit_events). Roles and permissions are the app's own (org_can).
import { serviceClient } from "../_shared/clients.ts";
import { clientIp, corsHeaders, json, log } from "../_shared/http.ts";
import { eraseAccount } from "../_shared/erasure.ts";

// PERF (D253): work that does not decide the answer (session logging, purging expired demo accounts) runs after the
// response, like analyze's background job. Outside the edge runtime (tests) it still runs, just not awaited.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
function afterResponse(work: Promise<unknown>) {
  const safe = work.catch((e) => log("demo_background_failed", { error: String(e).slice(0, 200) }));
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(safe);
}

const env = (k: string) => Deno.env.get(k);
export const DEMO_PERSONAS: Record<string, string> = {
  owner: "owner@demo.saleem.app",
  admin: "orgadmin@demo.saleem.app",
  compliance_lead: "lead@demo.saleem.app",
  reviewer: "reviewer@demo.saleem.app",
  legal: "legal@demo.saleem.app",
  creator: "marketer@demo.saleem.app",
  external_uploader: "partner@demo.saleem.app",
  external_reviewer: "extreviewer@demo.saleem.app",
  viewer: "viewer@demo.saleem.app",
  // D211: the individual / content-creator demo. A personal workspace only: no organisation, no role.
  individual: "individual@demo.saleem.app",
};

async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (env("DEMO_MODE") !== "true") return json({ error: "demo_disabled" }, 404);

  const body = await req.json().catch(() => ({}));
  const persona = typeof body.persona === "string" ? body.persona : "";
  const email = DEMO_PERSONAS[persona];
  if (!email) return json({ error: "unknown_persona" }, 400);

  const db = serviceClient();
  const ip = clientIp(req.headers);
  // C5: the IP hash needs a secret salt on a hosted project (a public constant makes IPv4 hashes reversible).
  const salt = env("DEMO_IP_SALT")?.trim() || (/.supabase.co/.test(env("SUPABASE_URL") ?? "") ? null : "saleem-demo-local");
  if (!salt) {
    log("demo_login_refused", { reason: "DEMO_IP_SALT not set" });
    return json({ error: "demo_misconfigured" }, 503);
  }
  const ipHash = await sha256(`${salt}:${ip}`);
  // D187: default matches the documented 20 sessions per IP and hour; production sets DEMO_RATE_PER_HOUR explicitly.
  const limit = Number(env("DEMO_RATE_PER_HOUR") ?? 20);
  const since = new Date(Date.now() - 3600_000).toISOString();
  const rateCheck = db.from("demo_sessions").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since);

  // D215: the individual demo is per session — a fresh personal workspace for every visitor.
  if (persona === "individual") {
    return await individualSession(db, ipHash, async () => ((await rateCheck).count ?? 0) >= limit);
  }

  // PERF (D253): the rate check, the persona lookup and the sandbox list are independent: one round trip, not three.
  // The user must exist and be confined to sandbox organisations (unchanged checks).
  const [{ count }, user, { data: sandboxes }] = await Promise.all([rateCheck, userByEmail(db, email), db.from("demo_sandbox_orgs").select("org_id")]);
  if ((count ?? 0) >= limit) return json({ error: "rate_limited" }, 429);
  if (user === "error") return json({ error: "lookup_failed" }, 500);
  if (!user) return json({ error: "demo_not_seeded" }, 503);
  const [{ data: members }, { data: platformAdmin }] = await Promise.all([
    db.from("org_members").select("org_id, role").eq("user_id", user.id),
    db.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin"),
  ]);
  const sandbox = new Set((sandboxes ?? []).map((s) => s.org_id));
  const confined = Boolean(members?.length) && !members!.some((m) => !sandbox.has(m.org_id));
  if (!confined || (platformAdmin ?? []).length) {
    log("demo_login_refused", { persona, reason: "not_confined_to_sandbox" });
    return json({ error: "not_a_sandbox_user" }, 403);
  }

  const { data: link, error: linkErr } = await db.auth.admin.generateLink({ type: "magiclink", email });
  if (linkErr || !link?.properties?.hashed_token) return json({ error: "session_failed" }, 500);
  // PERF: note on the account where this role works, so the next sign-in can ask for the dashboard's data one round trip
  // earlier. A hint only (the app still reads the memberships, RLS checks every row); written when missing or changed.
  const home = members!.length === 1 ? { org: members![0].org_id, role: members![0].role } : null;
  const known = link.user?.app_metadata?.demo_home as typeof home | undefined;
  if (known?.org !== home?.org || known?.role !== home?.role)
    afterResponse(db.auth.admin.updateUserById(user.id, { app_metadata: { demo_home: home } }));
  afterResponse(Promise.all([
    db.from("demo_sessions").insert({ persona, user_id: user.id, ip_hash: ipHash }),
    db.from("audit_events").insert({ actor: user.id, action: "demo.session", target_table: "auth.users", target_id: user.id, meta: { persona } }),
  ]));
  log("demo_login", { persona });
  return json({ token_hash: link.properties.hashed_token, persona }, 200);
});

// ---- D215: per-session individual demo -------------------------------------------------------------------------
// Each «individual» demo login creates its own short-lived account (random email, random password that never leaves
// the server) with a personal workspace flagged is_demo and expiring after DEMO_SESSION_HOURS (2). Visitors therefore
// never see each other's uploads. The workspace is seeded with copies of the template account's text sample ads
// (individual@demo.saleem.app, created by the demo seed; nobody signs in as it). Shared AI protections are kept:
// is_demo personal workspaces count in the daily demo cap, and a session's data is purged only PURGE_AFTER_HOURS
// (26) after it expired, so its usage still counts during the 24-hour window. DEMO_MAX_PERSONAL_SESSIONS caps
// concurrent sessions (default 200).
type Db = ReturnType<typeof serviceClient>;

/** C5: persona lookup by email through the service-role RPC (listUsers pages stop at 1,000 users). */
async function userByEmail(db: Db, email: string): Promise<{ id: string } | null | "error"> {
  const { data, error } = await db.rpc("demo_user_id", { _email: email });
  if (error) return "error";
  return typeof data === "string" ? { id: data } : null;
}
const SESSION_HOURS = 2;
const PURGE_AFTER_HOURS = 26;

/**
 * Expired sessions (PURGE_AFTER_HOURS after expiry) are erased like a self-service account deletion (C5): one
 * transaction (delete_account_data: personal content erased, immutable review rows keep the id as a tombstone, auth
 * user deleted), then the media folders. auth.users therefore no longer grows with every demo visit.
 */
async function purgeExpired(db: Db) {
  const before = new Date(Date.now() - PURGE_AFTER_HOURS * 3600_000).toISOString();
  const { data: expired } = await db.from("personal_workspaces").select("user_id")
    .eq("is_demo", true).is("purged_at", null).not("expires_at", "is", null).lt("expires_at", before).limit(10);
  for (const { user_id: uid } of (expired ?? []) as { user_id: string }[]) {
    try {
      const { removed } = await eraseAccount(db, uid);
      log("demo_personal_purged", { files: removed });
    } catch (e) {
      log("demo_personal_purge_failed", { error: String(e).slice(0, 200) });
    }
  }
}

async function individualSession(db: Db, ipHash: string, overRate: () => Promise<boolean>): Promise<Response> {
  // PERF (D253): purging expired sessions (up to 10 account erasures) no longer delays the visitor: it runs after the
  // response. Independent reads run together; the copies are written in bulk. Checks are unchanged.
  const now = new Date().toISOString();
  // The rate check runs beside the first reads and is answered before anything is created.
  const [limited, { count: active }, template] = await Promise.all([
    overRate(),
    db.from("personal_workspaces").select("user_id", { count: "exact", head: true }).eq("is_demo", true).gt("expires_at", now),
    userByEmail(db, DEMO_PERSONAS.individual),
  ]);
  if (limited) return json({ error: "rate_limited" }, 429);
  if ((active ?? 0) >= Number(env("DEMO_MAX_PERSONAL_SESSIONS") ?? 200)) return json({ error: "rate_limited" }, 429);
  afterResponse(purgeExpired(db));

  // The template account must exist and be a personal demo only (no organisation, not a platform admin).
  if (template === "error") return json({ error: "lookup_failed" }, 500);
  if (!template) return json({ error: "demo_not_seeded" }, 503);
  const [{ data: tMembers }, { data: tWorkspace }, { data: ads }] = await Promise.all([
    db.from("org_members").select("org_id").eq("user_id", template.id),
    db.from("personal_workspaces").select("is_demo").eq("user_id", template.id).maybeSingle(),
    db.from("promotions")
      .select("title, sector, channels, communication_type, audience, is_paid, distribution, caption, current_version_id")
      .eq("owner_id", template.id).is("org_id", null).neq("review_status", "archived").limit(5),
  ]);
  if ((tMembers ?? []).length || (tWorkspace as { is_demo?: boolean } | null)?.is_demo !== true) {
    log("demo_login_refused", { persona: "individual", reason: "template_not_confined" });
    return json({ error: "not_a_sandbox_user" }, 403);
  }

  const rand = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, "0")).join("");
  const email = `individual-${rand}@demo.saleem.app`;
  const password = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
  const templateAds = (ads ?? []) as Record<string, unknown>[];
  const versionIds = templateAds.map((a) => a.current_version_id as string).filter(Boolean);
  const [{ data: created, error: cErr }, { data: versions }] = await Promise.all([
    db.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { display_name: "صانع محتوى (تجريبي)" },
      app_metadata: { demo: true, ephemeral: true },
    }),
    versionIds.length
      ? db.from("submissions").select("id, kind, title, caption, text_content, platform, product_category, is_paid_ad, has_written_contract, ai_used").in("id", versionIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);
  if (cErr || !created?.user) return json({ error: "session_failed" }, 500);
  const uid = created.user.id;
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000).toISOString();
  const { error: wErr } = await db.from("personal_workspaces").insert({ user_id: uid, display_name: "صانع محتوى (تجريبي)", is_demo: true, expires_at: expires });
  if (wErr) {
    await db.auth.admin.deleteUser(uid);
    return json({ error: "session_failed" }, 500);
  }

  // Copies of the template's text sample ads (own rows of the new session; media is never copied).
  const byId = new Map(((versions ?? []) as Record<string, unknown>[]).map((v) => [v.id as string, v]));
  const copies = templateAds.flatMap((ad) => {
    const v = byId.get(ad.current_version_id as string);
    if (!v || v.kind !== "text") return [];
    const { id: _versionId, ...fields } = v;
    const pid = crypto.randomUUID();
    return [{
      promotion: {
        id: pid, owner_id: uid, org_id: null, title: ad.title, sector: ad.sector, channels: ad.channels,
        communication_type: ad.communication_type, audience: ad.audience, is_paid: ad.is_paid, distribution: ad.distribution, caption: ad.caption,
      },
      submission: { ...fields, id: crypto.randomUUID(), user_id: uid, promotion_id: pid, sha256: rand },
    }];
  });
  // QA3-3 (D252): the session starts on the demo Creator plan with a live subscription row, exactly as the daily
  // demo_reset_subscriptions() sets it; without the row /billing showed Free as "your plan" beside a Creator hero.
  const [, , promos, { data: link, error: linkErr }] = await Promise.all([
    db.from("subscriptions").insert({
      user_id: uid, plan_id: "creator", status: "active", interval: "month",
      current_period_start: new Date().toISOString(), current_period_end: new Date(Date.now() + 30 * 86400_000).toISOString(),
    }),
    db.from("profiles").update({ plan_id: "creator" }).eq("id", uid),
    copies.length ? db.from("promotions").insert(copies.map((c) => c.promotion)) : Promise.resolve({ error: null }),
    db.auth.admin.generateLink({ type: "magiclink", email }),
  ]);
  if (linkErr || !link?.properties?.hashed_token) return json({ error: "session_failed" }, 500);
  if (copies.length && !promos.error) await db.from("submissions").insert(copies.map((c) => c.submission));
  afterResponse(Promise.all([
    db.from("demo_sessions").insert({ persona: "individual", user_id: uid, ip_hash: ipHash }),
    db.from("audit_events").insert({ actor: uid, action: "demo.session", target_table: "auth.users", target_id: uid, meta: { persona: "individual", ephemeral: true, expires_at: expires } }),
  ]));
  log("demo_login", { persona: "individual", ephemeral: true });
  return json({ token_hash: link.properties.hashed_token, persona: "individual" }, 200);
}
