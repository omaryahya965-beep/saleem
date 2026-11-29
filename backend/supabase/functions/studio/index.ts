// SALEEM AI Studio (D207). POST { draft_id, action: "estimate" | "script" | "scene" | "review", provider?, scene_index?, note? }
// with the caller's JWT. The provider is always chosen explicitly by the user:
//   - "template": deterministic script from the brief, no AI request, no quota;
//   - "gemini" (the AI option; "ai" is accepted too): the provider chain — at most one structured request per
//                 configured model (Gemini primary, Gemini fallback, OpenAI), metered once per draft (C1, capability
//                 «script», ref = draft id; ≤ 20 generations per draft), validated against invented claims. The
//                 provider that actually answered is recorded (script_provider, ai_usage).
// "review" runs the deterministic claims engine on the script (no AI request). Nothing here creates an advertisement.
import { serviceClient, userClient } from "../_shared/clients.ts";
import { corsHeaders, json, log } from "../_shared/http.ts";
import { aiChain } from "../_shared/providers/index.ts";
import { Ledger } from "../_shared/providers/ledger.ts";
import { ProviderError } from "../_shared/providers/types.ts";
import { SchemaError } from "../_shared/pipeline/schema.ts";
import { priceEnvName, priceOf } from "../_shared/pipeline/cost.ts";
import { reserve, settle } from "../_shared/usage.ts";
import {
  STUDIO_INSTRUCTIONS,
  STUDIO_SCHEMA,
  StudioError,
  buildStudioPrompt,
  estimateScriptCost,
  normalizeBrief,
  reviewScript,
  templateScript,
  validateScript,
  type StudioScript,
} from "../_shared/studio.ts";

const env = (k: string) => Deno.env.get(k);
const TIMEOUT_MS = 60_000;
const OPEN = ["brief", "script_ready", "reviewed", "rendered", "failed"];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing authorization" }, 401);
  const body = await req.json().catch(() => ({}));
  const draftId = typeof body.draft_id === "string" ? body.draft_id : null;
  const action = ["estimate", "script", "scene", "review"].includes(body.action) ? body.action : "estimate";
  const provider = body.provider === "gemini" || body.provider === "ai" ? "ai" : "template";
  if (!draftId) return json({ error: "code:draft_required" }, 400);

  const db = userClient(token);
  const admin = serviceClient();
  const { data: me } = await db.auth.getUser(token);
  const { data: draft } = await db.from("studio_drafts").select("*").eq("id", draftId).maybeSingle();
  if (!draft || !me.user || draft.created_by !== me.user.id) return json({ error: "code:not_found" }, 404);
  if (!OPEN.includes(draft.status)) return json({ error: "code:invalid_status" }, 409);
  const { data: allowed } = await db.rpc("can_use_studio", { _org: draft.org_id });
  if (allowed !== true) return json({ error: "code:forbidden" }, 403);

  const brief = normalizeBrief(draft.brief);
  const chain = aiChain(env);
  const model = chain?.primary?.model ?? null;
  // Today's price of the primary model (PRICE_<MODEL> override, dated price changes); null when unverified.
  const listed = model ? priceOf(model, env(priceEnvName(model))) : null;
  const price = listed ? { input: listed.input, output: listed.output } : null;
  const now = () => new Date().toISOString();

  if (action === "estimate") {
    const { data: allowance } = await db.rpc("ai_allowance", { _org: draft.org_id, _capability: "script" });
    return json({
      providers: { template: { configured: true }, gemini: { configured: Boolean(chain), model, provider: chain?.primary?.provider ?? null } },
      estimate: { ...estimateScriptCost(buildStudioPrompt(brief), price), model },
      allowance,
    });
  }

  if (action === "review") {
    if (!draft.script) return json({ error: "code:no_script" }, 409);
    let script: StudioScript;
    try {
      script = validateScript(draft.script, brief);
    } catch (e) {
      // A fabricated statement typed by the user is reported by the review rather than rejected.
      if (!(e instanceof StudioError) || !e.code.startsWith("fabricated_")) return json({ error: `code:${(e as StudioError).code ?? "schema"}` }, 422);
      script = draft.script as StudioScript;
    }
    const items = reviewScript(script, brief);
    const review = { items, checked_at: now(), engine: "deterministic" };
    await admin.from("studio_drafts").update({ review, status: "reviewed", updated_at: now() }).eq("id", draftId).in("status", OPEN);
    return json({ review });
  }

  // script | scene
  const sceneIndex = action === "scene" ? Number(body.scene_index) : null;
  const current = draft.script as StudioScript | null;
  if (action === "scene" && (!current || !Number.isInteger(sceneIndex) || sceneIndex! < 0 || sceneIndex! >= current.scenes.length))
    return json({ error: "code:invalid_scene" }, 400);

  if (provider === "template") {
    const fresh = templateScript(brief);
    const script =
      action === "scene" && current
        ? { ...current, scenes: current.scenes.map((s, i) => (i === sceneIndex ? { ...(fresh.scenes[Math.min(i, fresh.scenes.length - 1)] ?? s), index: i, start: s.start, duration: s.duration } : s)) }
        : fresh;
    await admin.from("studio_drafts").update({ script, review: null, status: "script_ready", script_provider: current && action === "scene" ? draft.script_provider ?? "template" : "template", error_code: null, updated_at: now() }).eq("id", draftId).in("status", OPEN);
    return json({ script, provider: "template" });
  }

  // AI: configured, within the draft's attempt cap, metered (C1), claimed atomically.
  if (!chain) return json({ error: "code:provider_not_configured" }, 503);
  if (draft.attempts >= 20) return json({ error: "code:too_many_attempts" }, 429);
  const reserved = await reserve(admin, env, { capability: "script", user: me.user.id, org: draft.org_id ?? null, ref: draftId });
  if (!reserved.ok) return json({ error: reserved.code }, reserved.status);
  const previous = draft.status;
  const { data: claimed } = await admin.from("studio_drafts")
    .update({ status: "generating", attempts: draft.attempts + 1, error_code: null, updated_at: now() })
    .eq("id", draftId).in("status", OPEN).select("id").maybeSingle();
  if (!claimed) return json({ error: "code:job_in_progress" }, 409);

  const prompt = buildStudioPrompt(brief, action === "scene" && current ? { index: sceneIndex!, current, note: String(body.note ?? "") } : undefined);
  const ledger = new Ledger();
  try {
    const res = await chain.generate({
      operation: "script", system: STUDIO_INSTRUCTIONS, parts: [{ text: prompt }], schema: STUDIO_SCHEMA as unknown as Record<string, unknown>,
      parse: (raw) => validateScript(raw, brief), temperature: 0.6, deadline: Date.now() + TIMEOUT_MS, rounds: 1, schemaRetries: 0,
    }, ledger);
    let script = res.data;
    if (action === "scene" && current) {
      const replacement = script.scenes[sceneIndex!] ?? script.scenes[0]!;
      script = { ...current, scenes: current.scenes.map((s, i) => (i === sceneIndex ? { ...replacement, index: i, start: s.start, duration: s.duration } : s)) };
    }
    const cost = ledger.cost(env);
    await settle(admin, env, reserved.reservation, { status: "succeeded", ledger });
    // studio_drafts.script_provider allows gemini | template | manual (contract change requested for openai): an
    // OpenAI answer is stored as null there, never as «gemini»; ai_usage records the provider that answered.
    await admin.from("studio_drafts").update({ script, review: null, status: "script_ready", script_provider: res.provider === "gemini" ? "gemini" : null, updated_at: now() }).eq("id", draftId);
    return json({ script, provider: res.provider, model: res.model, fallback: res.fallback, usage: { ...res.usage, cost_usd: cost } });
  } catch (e) {
    const code = e instanceof StudioError ? e.code : e instanceof SchemaError ? "schema" : e instanceof ProviderError ? providerCode(e) : "provider_error";
    log("studio_failed", { draft: draftId, code, attempts: ledger.attempts });
    await settle(admin, env, reserved.reservation, { status: "failed", ledger, failure: code });
    await admin.from("studio_drafts").update({ status: previous === "brief" ? "failed" : previous, error_code: code, updated_at: now() }).eq("id", draftId);
    return json({ error: `code:${code}` }, code === "provider_quota" ? 429 : 502);
  }
});

/** Provider failure → the existing studio error codes (provider_quota, overloaded, timeout, provider_error). */
function providerCode(e: ProviderError): string {
  switch (e.info?.code) {
    case "insufficient_quota":
    case "rate_limited":
      return "provider_quota";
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
