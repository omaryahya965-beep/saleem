// SALEEM ask (Phase 7.4) — read-only assistant. POST { org_id?, question, lang } with the caller's JWT.
// Every read uses the caller's own client (RLS applies); nothing is written except usage metering. Answers cite links
// to rules, promotions and findings the caller can open. The AI provider chain (Gemini, then OpenAI) only phrases the
// answer from those sources; without a provider (or without allowance) the sources are listed as they are. Every
// model answer is metered (C1, capability «ask», org or personal); `limited` carries the refusal reason.
//
// Organisation mode (org_id): unchanged — the organisation's ask_saleem feature and membership are required.
// Personal mode (no org_id, D211): the caller's personal workspace is required; sources are VERIFIED ACTIVE rules only
// (never drafts, never any organisation's internal policies) and the caller's own personal advertisements.
import { serviceClient, userClient } from "../_shared/clients.ts";
import { corsHeaders, json, log } from "../_shared/http.ts";
import { aiChain } from "../_shared/providers/index.ts";
import { Ledger } from "../_shared/providers/ledger.ts";
import { reserve, settle, type RefusalReason } from "../_shared/usage.ts";
import { ASK_INSTRUCTIONS, groundedAnswer, orFilter, plainAnswer, terms, type AskSource } from "../_shared/ask.ts";

const env = (k: string) => Deno.env.get(k);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "missing authorization" }, 401);
  const body = await req.json().catch(() => ({}));
  const orgId = typeof body.org_id === "string" && body.org_id ? body.org_id : null;
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
  const lang: "ar" | "en" = body.lang === "en" ? "en" : "ar";
  if (question.length < 3) return json({ error: "code:question_required" }, 400);

  const db = userClient(token);
  const { data: me } = await db.auth.getUser(token);
  if (!me?.user) return json({ error: "missing authorization" }, 401);

  if (orgId) {
    const { data: on } = await db.rpc("org_feature", { _org: orgId, _key: "ask_saleem" });
    const { data: member } = await db.from("org_members").select("user_id").eq("org_id", orgId).limit(1);
    if (on !== true || !member?.length) return json({ error: "code:feature_off" }, 403);
  } else {
    const { data: ws } = await db.from("personal_workspaces").select("user_id").eq("user_id", me.user.id).maybeSingle();
    if (!ws) return json({ error: "code:no_personal_workspace" }, 403);
  }

  const ts = terms(question);
  const sources: AskSource[] = [];
  if (ts.length) {
    let rulesQ = db.from("rules").select("id, code, title_ar, title_en, summary_ar, review_state, pack").eq("is_active", true)
      .or(orFilter(["code", "title_ar", "title_en", "summary_ar"], ts)).limit(5);
    if (!orgId) rulesQ = rulesQ.eq("review_state", "active");
    const promosQ = orgId
      ? db.from("promotions").select("id, title, review_status").eq("org_id", orgId).or(orFilter(["title"], ts)).limit(5)
      : db.from("promotions").select("id, title, review_status").is("org_id", null).eq("owner_id", me.user.id).or(orFilter(["title"], ts)).limit(5);
    // findings has TWO FKs to submissions (submission_id, resolved_in_submission_id): name the FK, or PostgREST rejects
    // the embed (PGRST201) and Ask never cites a finding.
    const findingsQ = orgId
      ? db.from("findings").select("id, rule_code, explanation_ar, explanation_en, submission_id, submissions!findings_submission_id_fkey(promotion_id)").or(orFilter(["rule_code", "explanation_ar"], ts)).limit(5)
      : db.from("findings").select("id, rule_code, explanation_ar, explanation_en, submission_id, submissions!findings_submission_id_fkey!inner(promotion_id, user_id, org_id)")
          .eq("submissions.user_id", me.user.id).is("submissions.org_id", null).or(orFilter(["rule_code", "explanation_ar"], ts)).limit(5);
    const [rules, promos, findings] = await Promise.all([rulesQ, promosQ, findingsQ]);
    for (const r of rules.data ?? []) {
      sources.push({ kind: "rule", id: r.id, title: `${r.code} · ${lang === "en" ? r.title_en : r.title_ar}`, detail: `${r.review_state}${r.summary_ar ? ` — ${String(r.summary_ar).slice(0, 200)}` : ""}`, link: `/rules?q=${encodeURIComponent(r.code)}` });
    }
    for (const p of promos.data ?? []) sources.push({ kind: "promotion", id: p.id, title: p.title, detail: orgId ? p.review_status : "", link: `/promotions/${p.id}` });
    for (const f of findings.data ?? []) {
      const pid = (f.submissions as unknown as { promotion_id: string | null } | null)?.promotion_id;
      if (!pid) continue;
      sources.push({ kind: "finding", id: f.id, title: f.rule_code, detail: String((lang === "en" ? f.explanation_en : f.explanation_ar) ?? "").slice(0, 200), link: `/promotions/${pid}` });
    }
  }

  let answer = plainAnswer(sources, lang);
  let model = false;
  let limited: RefusalReason | null = null;
  const chain = aiChain(env);
  if (sources.length && chain) {
    // C1: every model answer (organisation or personal) is metered; a refusal keeps the listed sources.
    const admin = serviceClient();
    const reserved = await reserve(admin, env, { capability: "ask", user: me.user.id, org: orgId, ref: null });
    if (!reserved.ok) limited = reserved.reason;
    else {
      const ledger = new Ledger();
      try {
        const res = await chain.generate({
          operation: "ask",
          system: ASK_INSTRUCTIONS,
          parts: [{ text: `Question: ${question}\n\nSources:\n${sources.map((s, i) => `[${i + 1}] (${s.kind}) ${s.title} — ${s.detail}`).join("\n")}` }],
          parse: (raw) => groundedAnswer(String(raw), sources.length, sources.map((s) => `${s.title} ${s.detail}`).join(" ")),
          maxOutputTokens: 800,
          deadline: Date.now() + 45_000,
          rounds: 1,
          schemaRetries: 0,
        }, ledger);
        answer = res.data;
        model = true;
        await settle(admin, env, reserved.reservation, { status: "succeeded", ledger });
      } catch (e) {
        await settle(admin, env, reserved.reservation, { status: "failed", ledger });
        log("ask_model_failed", { error: String((e as Error)?.message ?? e).slice(0, 200) });
      }
    }
  }
  return json({ answer, sources, model, limited, scope: orgId ? "organization" : "personal" });
});
