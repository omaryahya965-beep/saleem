// SALEEM internal-rules-draft (Phase 6.7) — drafts internal-policy rules from a brand guideline.
// POST { org_id, guideline_id } with the caller's JWT. The caller must be an owner/admin with
// features.internal_rules on. Uses the AI provider chain (Gemini, then OpenAI) when a provider is configured and the
// «rule_draft» allowance allows it (C1, ref = guideline id: re-running the same guideline is counted once); otherwise
// one draft per directive sentence, marked heuristic_draft. Every draft starts as status 'draft'
// and must be edited and approved by a person before it runs. Never drafts regulatory rules.
import { serviceClient, userClient } from "../_shared/clients.ts";
import { corsHeaders, json, log } from "../_shared/http.ts";
import { aiChain } from "../_shared/providers/index.ts";
import { Ledger } from "../_shared/providers/ledger.ts";
import type { ProviderChain } from "../_shared/providers/chain.ts";
import { reserve, settle, type RefusalReason } from "../_shared/usage.ts";
import { SchemaError } from "../_shared/pipeline/schema.ts";
import { cleanDrafts, DRAFT_SCHEMA, heuristicDrafts, type DraftRule } from "../_shared/rules/internal.ts";

const env = (k: string) => Deno.env.get(k);

const INSTRUCTIONS = `You turn a company's brand guideline into internal checks for marketing reviewers.
Return at most 15 rules. Each rule: code "INT-" + 2–24 capital letters/digits/hyphens, a short Arabic title and one
Arabic sentence saying what to check in an ad (logo, colours, fonts, tone, wording). Only use what the guideline says.
These are internal company policy, not regulation: never cite or invent laws, regulators or articles.`;

/** No usable draft in the answer is an invalid answer (the next provider, then the heuristic drafts). */
function validDrafts(raw: unknown): DraftRule[] {
  const drafts = cleanDrafts(raw);
  if (!drafts.length) throw new SchemaError("no valid internal rule drafts");
  return drafts;
}

function draftWithModel(chain: ProviderChain, text: string, ledger: Ledger): Promise<DraftRule[]> {
  return chain.generate({
    operation: "rule_draft", system: INSTRUCTIONS, parts: [{ text: `Brand guideline text:\n${text.slice(0, 40_000)}` }],
    schema: DRAFT_SCHEMA as unknown as Record<string, unknown>, parse: validDrafts, maxOutputTokens: 4000,
    deadline: Date.now() + 90_000, rounds: 1,
  }, ledger).then((r) => r.data);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing authorization" }, 401);
  const body = await req.json().catch(() => ({}));
  const orgId = typeof body.org_id === "string" ? body.org_id : null;
  const guidelineId = typeof body.guideline_id === "string" ? body.guideline_id : null;
  if (!orgId || !guidelineId) return json({ error: "org_id and guideline_id are required" }, 400);

  const asUser = userClient(token);
  const { data: allowed } = await asUser.rpc("can_manage_internal_rules", { _org: orgId });
  if (allowed !== true) return json({ error: "code:forbidden" }, 403);
  const { data: guideline } = await asUser.from("brand_guidelines").select("id, text_ar").eq("id", guidelineId).eq("org_id", orgId).maybeSingle();
  if (!guideline) return json({ error: "code:not_found" }, 404);

  const db = serviceClient();
  const chain = aiChain(env);
  let drafts: DraftRule[] = heuristicDrafts(guideline.text_ar as string);
  let source: "model_draft" | "heuristic_draft" = "heuristic_draft";
  let limited: RefusalReason | null = null;
  if (chain) {
    const { data: me } = await asUser.auth.getUser(token);
    const reserved = me?.user ? await reserve(db, env, { capability: "rule_draft", user: me.user.id, org: orgId, ref: guidelineId }) : null;
    if (reserved && !reserved.ok) limited = reserved.reason;
    else if (reserved?.ok) {
      const ledger = new Ledger();
      try {
        drafts = await draftWithModel(chain, guideline.text_ar as string, ledger);
        source = "model_draft";
        await settle(db, env, reserved.reservation, { status: "succeeded", ledger });
      } catch (e) {
        await settle(db, env, reserved.reservation, { status: "failed", ledger });
        log("internal_rules_draft_failed", { org_id: orgId, error: String((e as Error)?.message ?? e).slice(0, 200) });
      }
    }
  }

  const { data: existing } = await db.from("internal_rules").select("code, title_ar, instruction_ar, status").eq("org_id", orgId);
  // D196: re-running the extraction must not duplicate rules the organisation already has (any non-archived status).
  const norm = (x: string) => x.normalize("NFKC").replace(/[ً-ٟـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/\s+/g, " ").trim().toLowerCase();
  const known = new Set((existing ?? []).filter((r) => r.status !== "archived").flatMap((r) => [norm(String(r.title_ar)), norm(String(r.instruction_ar))]));
  const taken = new Set((existing ?? []).map((r) => r.code as string));
  const rows = drafts
    .filter((d) => !known.has(norm(d.title_ar)) && !known.has(norm(d.instruction_ar)))
    .map((d) => {
      let code = d.code;
      for (let i = 2; taken.has(code); i++) code = `${d.code.slice(0, 21)}-${i}`;
      taken.add(code);
      return { org_id: orgId, code, title_ar: d.title_ar, instruction_ar: d.instruction_ar, source, guideline_id: guidelineId, status: "draft" };
    });
  if (rows.length) {
    const { error } = await db.from("internal_rules").insert(rows);
    if (error) return json({ error: "code:insert_failed" }, 500);
  }
  log("internal_rules_drafted", { org_id: orgId, count: rows.length, source, limited });
  return json({ drafted: rows.length, source, limited });
});
