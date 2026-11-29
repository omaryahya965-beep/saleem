// Live smoke test of the production provider chain (needs GEMINI_API_KEY and/or OPENAI_API_KEY; costs a few cents).
//   npm --workspace backend run smoke
// 1. Transcribes the committed Arabic "slimming tea" ad (tests/fixtures/synthetic/slimming-tea-ar.mp3).
// 2. Analyses transcript + a frame with on-screen Arabic text through the chain (Gemini → fallback → OpenAI).
// 3. Runs the v2 rule engine and prints findings (with evidence status), the provider trace, tokens and cost.
// Set AI_PROVIDER_CHAIN=openai to exercise the OpenAI fallback alone.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { providerConfig } from "../supabase/functions/_shared/providers/index.ts";
import type { SubmissionData } from "../supabase/functions/_shared/types.ts";
import { loadEnv } from "./lib.ts";
import { analyzeLive } from "./live.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.resolve(here, "../tests/fixtures/synthetic");
const env = loadEnv();
const audioFile = path.join(fixtures, "slimming-tea-ar.mp3");
if (!fs.existsSync(audioFile)) throw new Error(`missing fixture ${audioFile}`);
console.log("chain:", JSON.stringify(providerConfig(env)));

const submission: SubmissionData = {
  id: "smoke", is_demo: false, kind: "video", caption: "جربت شاي التنحيف الجديد 🔥", platform: "snapchat",
  product_category: "health", is_paid_ad: true, has_written_contract: false, ai_used: false, mawthooq_license_no: null,
  status: "analyzing", progress: 0, current_step: "llm", duration_seconds: 20,
};
const frame = fs.readFileSync(path.join(fixtures, "frame-12s.jpg")).toString("base64");
const t0 = Date.now();
const out = await analyzeLive(env, {
  submission,
  audio: { blob: new Blob([fs.readFileSync(audioFile)], { type: "audio/mpeg" }), name: "slimming-tea-ar.mp3" },
  frames: [{ t: 12, url: `data:image/jpeg;base64,${frame}` }],
});
console.log(`\nASR ${out.asr?.provider}:${out.asr?.model} review=${out.asr?.requires_human_review}`);
for (const s of out.segments) console.log(`  [${s.start.toFixed(1)}–${s.end.toFixed(1)}]${s.uncertain ? " (unclear)" : ""} ${s.text}`);
console.log(`\nModel ${out.analysis.provider}:${out.analysis.model} fallback=${out.analysis.fallback} batches failed=${out.analysis.batchesFailed}`);
console.log(`\nStatus: ${out.result.overallStatus}`);
for (const f of out.result.findings)
  console.log(`  ${f.rule_code} ${f.severity.padEnd(9)} ${f.evidence_status.padEnd(14)} t=${f.evidence.t_start ?? "—"} [${f.source}] ${f.evidence.quote}`);
console.log("\nTrace:", out.trace);
// null = no verified price for a model (never reported as $0).
console.log(`Tokens ${JSON.stringify(out.tokens)} · cost ${out.cost === null ? "unknown" : `$${out.cost.toFixed(4)}`} · ${Date.now() - t0} ms`);
fs.writeFileSync(path.resolve(here, "results/provider-smoke.json"), JSON.stringify({ at: new Date().toISOString(), ...out, analysis: { ...out.analysis, raw: undefined } }, null, 2));
