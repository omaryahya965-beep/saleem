// SALEEM diagnostics — AI provider health and usage (D233, C5). POST with the caller's JWT.
// Returns ONLY non-secret facts: per provider (Gemini, OpenAI) whether a key is configured, the models, the chain
// order, the circuit-breaker state of this isolate, and usage totals:
//   - platform admins: platform-wide totals, plus a free models.get probe of each configured provider;
//   - organisation owners/admins: the totals of their own organisations only (no probe);
//   - everyone else: 403.
// Totals are bounded: the last WINDOW_DAYS days, at most MAX_RUNS runs (flagged `truncated` when the cap is hit).
import { serviceClient } from "../_shared/clients.ts";
import { corsHeaders, json, log } from "../_shared/http.ts";
import { providerConfig } from "../_shared/providers/index.ts";
import { sharedBreaker } from "../_shared/providers/breaker.ts";
import { probeGemini } from "../_shared/providers/gemini.ts";
import { probeOpenAI } from "../_shared/providers/openai.ts";

const env = (k: string) => Deno.env.get(k);
const WINDOW_DAYS = 30;
const MAX_RUNS = 2000;

interface RunRow { status: string; cost_usd: number | null; token_usage: { input_tokens?: number; output_tokens?: number } | null; llm_provider: string | null; fallback_used?: boolean | null }

function totals(runs: RunRow[]) {
  const out = { total_runs: runs.length, successful_runs: 0, failed_runs: 0, fallback_runs: 0, total_input_tokens: 0, total_output_tokens: 0, total_cost_usd: 0, unpriced_runs: 0, by_provider: {} as Record<string, number> };
  for (const r of runs) {
    if (r.status === "done") out.successful_runs++;
    else if (r.status === "failed") out.failed_runs++;
    if (r.fallback_used) out.fallback_runs++;
    // Completed runs whose model had no verified price: excluded from the total and reported, never counted as $0.
    if (r.cost_usd !== null && r.cost_usd !== undefined) out.total_cost_usd += Number(r.cost_usd);
    else if (r.status === "done") out.unpriced_runs++;
    out.total_input_tokens += r.token_usage?.input_tokens ?? 0;
    out.total_output_tokens += r.token_usage?.output_tokens ?? 0;
    const p = r.llm_provider ?? "unknown";
    out.by_provider[p] = (out.by_provider[p] ?? 0) + 1;
  }
  out.total_cost_usd = Number(out.total_cost_usd.toFixed(4));
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const db = serviceClient();
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  const { data: auth } = token ? await db.auth.getUser(token) : { data: null };
  if (!auth?.user) return json({ error: "invalid session" }, 401);
  const [{ data: platformAdmin }, { data: orgAdmin }] = await Promise.all([
    db.from("user_roles").select("role").eq("user_id", auth.user.id).eq("role", "admin").maybeSingle(),
    db.from("org_members").select("org_id").eq("user_id", auth.user.id).eq("access_status", "active").in("role", ["owner", "admin"]),
  ]);
  const orgIds = ((orgAdmin ?? []) as { org_id: string }[]).map((m) => m.org_id);
  if (!platformAdmin && !orgIds.length) return json({ error: "forbidden" }, 403);

  const cfg = providerConfig(env);
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();
  let runsQ = platformAdmin
    ? db.from("analysis_runs").select("status, cost_usd, token_usage, llm_provider, fallback_used")
    : db.from("analysis_runs").select("status, cost_usd, token_usage, llm_provider, fallback_used, submissions!inner(org_id)").in("submissions.org_id", orgIds);
  runsQ = runsQ.gte("started_at", since).order("started_at", { ascending: false }).limit(MAX_RUNS);
  const { data: runs, error } = await runsQ;
  if (error) log("diagnostics_usage_failed", { error: error.message.slice(0, 200) });

  const out: Record<string, unknown> = {
    scope: platformAdmin ? "platform" : "organization",
    chain: cfg.chain,
    providers: {
      gemini: { configured: cfg.gemini.configured, model: cfg.gemini.model, fallback_model: cfg.gemini.fallback_model, thinking_level: cfg.gemini.thinking_level, valid_model: cfg.gemini.valid_model },
      openai: { configured: cfg.openai.configured, model: cfg.openai.model, transcription_model: cfg.openai.transcription_model, valid_model: cfg.openai.valid_model },
    },
    // Kept for the existing admin page: the primary (first configured) provider and model.
    provider: cfg.chain.find((p) => cfg[p].configured) ?? null,
    model: cfg.chain.map((p) => cfg[p]).find((p) => p.configured)?.model ?? null,
    transcription_provider: cfg.chain.find((p) => cfg[p].configured) ?? null,
    transcription_model: cfg.chain.find((p) => cfg[p].configured) === "openai" ? cfg.openai.transcription_model : cfg.gemini.configured ? cfg.gemini.model : null,
    key_configured: cfg.chain.some((p) => cfg[p].configured),
    status: cfg.chain.some((p) => cfg[p].configured) ? "configured" : "missing_key",
    circuit: sharedBreaker.snapshot(),
    usage: { window_days: WINDOW_DAYS, truncated: (runs ?? []).length >= MAX_RUNS, ...totals((runs ?? []) as RunRow[]) },
  };

  if (platformAdmin) {
    // Free metadata requests only (no generation, nothing billed). Key values never leave the server.
    const probes: Record<string, unknown> = {};
    const probe = async (name: "gemini" | "openai", run: () => Promise<{ status: number; error_code: string | null }>) => {
      try {
        probes[name] = await run();
      } catch {
        probes[name] = { status: 503, error_code: "provider_down" };
      }
    };
    await Promise.all([
      cfg.gemini.configured ? probe("gemini", () => probeGemini(env("GEMINI_API_KEY")!.trim(), cfg.gemini.model)) : null,
      cfg.openai.configured ? probe("openai", () => probeOpenAI(env("OPENAI_API_KEY")!.trim(), cfg.openai.model)) : null,
    ]);
    out.probes = probes;
    const primary = out.provider as string | null;
    const p = primary ? probes[primary] as { status: number; error_code: string | null } | undefined : undefined;
    if (p) {
      out.connection_test = { status: p.status, error_type: p.error_code, error_code: p.error_code };
      out.status = p.status === 200 ? "verified" : p.error_code ?? "error";
    }
  }

  log("diagnostics_run", { by: auth.user.id, scope: out.scope, status: out.status });
  return json(out);
});
