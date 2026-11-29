// SALEEM webhooks-deliver (Phase 7.2/7.3) — sends queued webhook / Slack / Teams deliveries.
// Called every minute by pg_cron (invoke_webhooks_deliver) with header x-cron-secret. Webhooks are signed with
// HMAC-SHA256 (x-saleem-signature, x-saleem-timestamp); failures retry with backoff (webhook_attempt).
// C5: rows are claimed atomically; private/loopback/link-local/metadata destinations are refused before every send;
// redirects are not followed and response bodies are never stored.
import { serviceClient } from "../_shared/clients.ts";
import { corsHeaders, json, log } from "../_shared/http.ts";
import { bodyFor, sign, type Delivery } from "../_shared/webhooks.ts";
import { destinationProblem } from "../_shared/egress.ts";

const env = (k: string) => Deno.env.get(k);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const db = serviceClient();
  const secret = req.headers.get("x-cron-secret") ?? "";
  const { data: ok } = await db.rpc("verify_cron_secret", { _secret: secret });
  if (!secret || ok !== true) return json({ error: "forbidden" }, 403);

  // C5: due rows are claimed atomically (SKIP LOCKED + a 5-minute lease), so overlapping runs never double-send.
  const { data: due, error } = await db.rpc("webhook_claim", { _limit: 50 });
  if (error) return json({ error: "lookup failed" }, 500);
  const appUrl = env("APP_URL") ?? "https://saleem-app.vercel.app";
  let sent = 0;
  type Claimed = { id: number; event: string; payload: unknown; kind: "webhook" | "slack" | "teams" | null; url: string | null; secret: string | null; active: boolean | null };
  for (const row of (due ?? []) as Claimed[]) {
    if (!row.active || !row.url || !row.kind) {
      await db.rpc("webhook_attempt", { _id: row.id, _ok: false, _code: 0, _error: "endpoint inactive" });
      continue;
    }
    // C5 SSRF guard: re-checked before every send (DNS may have changed since the endpoint was saved).
    const problem = await destinationProblem(row.url);
    if (problem) {
      await db.rpc("webhook_attempt", { _id: row.id, _ok: false, _code: 0, _error: `destination refused: ${problem}` });
      continue;
    }
    const d = row as unknown as Delivery;
    const body = bodyFor(row.kind, d, appUrl);
    const ts = String(Math.floor(Date.now() / 1000));
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (row.kind === "webhook") {
      headers["x-saleem-event"] = d.event;
      headers["x-saleem-timestamp"] = ts;
      headers["x-saleem-signature"] = await sign(row.secret ?? "", ts, body);
    }
    try {
      // Redirects are not followed (a redirect could point at an internal address); the response body is never read
      // or stored, only the status code.
      const res = await fetch(row.url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(10_000) });
      await res.body?.cancel();
      const ok = res.status >= 200 && res.status < 300;
      await db.rpc("webhook_attempt", { _id: row.id, _ok: ok, _code: res.status, _error: ok ? null : res.status >= 300 && res.status < 400 ? "redirect not followed" : `HTTP ${res.status}` });
      if (ok) sent++;
    } catch (e) {
      const timeout = (e as Error)?.name === "TimeoutError";
      await db.rpc("webhook_attempt", { _id: row.id, _ok: false, _code: 0, _error: timeout ? "timeout" : "network error" });
    }
  }
  log("webhooks_delivered", { due: due?.length ?? 0, sent });
  return json({ due: due?.length ?? 0, sent });
});
