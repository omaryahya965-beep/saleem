// SALEEM Fix — الإصلاح الذكي (D178). POST { job_id, action: "estimate" | "generate" } with the caller's JWT.
// estimate: no model call — prompt size, estimated cost, quota and provider configuration.
// generate: through the provider chain, at most ONE request per configured model (Gemini primary, Gemini fallback,
// OpenAI; never the same chargeable call twice), metered once per job (C1, capability «correction», ref = job id),
// validated against invented licences, approvals, clinical evidence and endorsements, stored as a plan + proposal
// for the user to review. Nothing here creates a version or approves anything: the user accepts explicitly and the
// new version is analysed afresh.
import { serviceClient, userClient } from "../_shared/clients.ts";
import { corsHeaders, json, log } from "../_shared/http.ts";
import { aiChain } from "../_shared/providers/index.ts";
import { Ledger } from "../_shared/providers/ledger.ts";
import { ProviderError } from "../_shared/providers/types.ts";
import { SchemaError } from "../_shared/pipeline/schema.ts";
import { priceEnvName, priceOf } from "../_shared/pipeline/cost.ts";
import { reserve, settle } from "../_shared/usage.ts";
import {
  FIX_INSTRUCTIONS,
  FIX_SCHEMA,
  FixValidationError,
  buildFixPrompt,
  estimateFixCost,
  mediaProviders,
  validateFixOutput,
  type FixInput,
} from "../_shared/fix.ts";

const env = (k: string) => Deno.env.get(k);
const TIMEOUT_MS = 90_000;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing authorization" }, 401);
  const body = await req.json().catch(() => ({}));
  const jobId = typeof body.job_id === "string" ? body.job_id : null;
  const action = body.action === "generate" ? "generate" : "estimate";
  if (!jobId) return json({ error: "code:job_required" }, 400);

  // Reads as the caller (RLS); writes with the service role only after the checks below.
  const db = userClient(token);
  const admin = serviceClient();
  const { data: me } = await db.auth.getUser(token);
  const { data: job } = await db.from("correction_jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job || !me.user || job.created_by !== me.user.id) return json({ error: "code:not_found" }, 404);

  const { data: check } = await db.rpc("can_fix_promotion", { _pid: job.promotion_id });
  const input = await loadInput(db, job);
  if (!input) return json({ error: "code:source_unavailable" }, 409);
  const prompt = buildFixPrompt(input);
  const chain = aiChain(env);
  const model = chain?.primary?.model ?? null;
  // Today's price of the primary model (PRICE_<MODEL> override, dated price changes); null when unverified.
  const listed = model ? priceOf(model, env(priceEnvName(model))) : null;
  const price = listed ? { input: listed.input, output: listed.output } : null;
  const estimate = estimateFixCost(prompt, price);

  if (action === "estimate") {
    return json({ estimate: { ...estimate, model }, quota: check, text_provider_configured: Boolean(chain), media_providers: mediaProviders(env), status: job.status });
  }

  if (!chain) {
    await admin.from("correction_jobs").update({ status: "failed", error_code: "provider_not_configured", updated_at: new Date().toISOString() }).eq("id", jobId).in("status", ["draft", "failed"]);
    return json({ error: "code:provider_not_configured" }, 503);
  }
  if (!(check as { ok?: boolean } | null)?.ok) return json({ error: `code:${(check as { reasons?: string[] } | null)?.reasons?.[0] ?? "forbidden"}` }, 403);
  if (job.attempts >= 3) return json({ error: "code:too_many_attempts" }, 429);

  // C1: one reservation per correction job (ref = job id): a duplicate click reuses it; limits apply before any call.
  const reserved = await reserve(admin, env, { capability: "correction", user: me.user.id, org: job.org_id ?? null, ref: jobId });
  if (!reserved.ok) return json({ error: reserved.code }, reserved.status);

  // Atomic claim: only a draft or failed job starts generating (duplicate clicks / tabs get 409).
  const { data: claimed } = await admin.from("correction_jobs")
    .update({ status: "generating", attempts: job.attempts + 1, error_code: null, provider: chain.primary!.provider, model, estimated_cost_usd: estimate.usd, updated_at: new Date().toISOString() })
    .eq("id", jobId).in("status", ["draft", "failed"]).select("id").maybeSingle();
  if (!claimed) return json({ error: "code:job_in_progress" }, 409);

  const ledger = new Ledger();
  try {
    // One request per configured model (no repeat of a chargeable call on the same model): primary, fallback, OpenAI.
    const res = await chain.generate({
      operation: "correction", system: FIX_INSTRUCTIONS, parts: [{ text: prompt }], schema: FIX_SCHEMA as unknown as Record<string, unknown>,
      parse: (raw) => validateFixOutput(raw, input), temperature: 0.2, deadline: Date.now() + TIMEOUT_MS, rounds: 1, schemaRetries: 0,
    }, ledger);
    const output = res.data;
    const cost = ledger.cost(env);
    await admin.from("correction_jobs").update({
      status: "ready", plan: output.plan, proposal: { caption: output.corrected_caption, script: output.corrected_script, disclosures: output.disclosures, changes: output.changes, limitations: output.limitations_ar },
      provider: res.provider, model: res.model, usage: { ...res.usage, cost_usd: cost, attempts: res.attempts, fallback: res.fallback }, updated_at: new Date().toISOString(),
    }).eq("id", jobId);
    await settle(admin, env, reserved.reservation, { status: "succeeded", ledger });
    return json({ status: "ready" });
  } catch (e) {
    const code = e instanceof FixValidationError ? e.code : e instanceof SchemaError ? "schema" : e instanceof ProviderError ? providerCode(e) : "provider_error";
    log("fix_failed", { job: jobId, code, attempts: ledger.attempts });
    await settle(admin, env, reserved.reservation, { status: "failed", ledger, failure: code });
    await admin.from("correction_jobs").update({ status: "failed", error_code: code, updated_at: new Date().toISOString() }).eq("id", jobId);
    return json({ error: `code:${code}` }, code === "quota" ? 429 : 502);
  }
});

/** Provider failure → the job's error code (the existing UI codes: quota, overloaded, timeout, provider_error). */
function providerCode(e: ProviderError): string {
  switch (e.info?.code) {
    case "insufficient_quota":
    case "rate_limited":
      return "quota";
    case "overloaded":
      return "overloaded";
    case "provider_down":
      return "timeout";
    case "safety_blocked":
      return "safety_blocked";
    default:
      return "provider_error";
  }
}

// deno-lint-ignore no-explicit-any
async function loadInput(db: any, job: any): Promise<FixInput | null> {
  const sid = job.source_submission_id as string;
  const [{ data: sub }, { data: promo }, { data: run }, { data: tr }] = await Promise.all([
    db.from("submissions").select("id, title, caption, text_content, kind").eq("id", sid).maybeSingle(),
    db.from("promotions").select("id, title, caption, product_id").eq("id", job.promotion_id).maybeSingle(),
    db.from("analysis_runs").select("id, on_screen_text").eq("submission_id", sid).order("started_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("transcripts").select("segments").eq("submission_id", sid).maybeSingle(),
  ]);
  if (!sub || !promo || !run) return null;
  const ids: string[] = job.selected_finding_ids ?? [];
  let fq = db.from("findings").select("id, rule_code, severity, finding_type, evidence_type, evidence_text, t_start, explanation_ar, fix_ar").eq("run_id", run.id);
  if (ids.length) fq = fq.in("id", ids);
  const [{ data: findings }, { data: product }, { data: responses }, { data: decisions }] = await Promise.all([
    fq,
    promo.product_id ? db.from("products").select("name_ar, sector, product_type").eq("id", promo.product_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("finding_responses").select("finding_id, comment, actor_role").eq("submission_id", sid).eq("actor_role", "reviewer"),
    db.from("review_decisions").select("comment, decision").eq("promotion_id", job.promotion_id).order("created_at", { ascending: false }).limit(3),
  ]);
  const notes = new Map<string, string>();
  for (const r of responses ?? []) if (r.comment) notes.set(r.finding_id, r.comment);
  return {
    title: promo.title ?? sub.title ?? "",
    caption: sub.caption || promo.caption || (sub.kind === "text" ? sub.text_content ?? "" : ""),
    transcript: ((tr?.segments as { start: number; end: number; text: string }[]) ?? []).slice(0, 200),
    onScreen: ((run.on_screen_text as { t: number; text: string }[]) ?? []).slice(0, 100),
    product: product ?? null,
    findings: (findings ?? []).map((f: Record<string, unknown>) => ({ ...f, t_start: f.t_start == null ? null : Number(f.t_start), reviewer_note: notes.get(f.id as string) ?? null })),
    preferences: job.preferences ?? {},
    instructions: job.instructions,
    reviewerFeedback: (decisions ?? []).map((d: { comment: string | null }) => d.comment).filter(Boolean),
  } as FixInput;
}
