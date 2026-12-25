// The 12 synthetic ads (real-ads.mjs) through the real function code on the isolated stack and the REAL Gemini model, behind
// the budget gateway (real-ai.mjs). Paid. Records times, tokens, cost, findings and transcript, and scores them.
//   node scripts/isolated-stack.mjs run -- node backend/bench/run-real.mjs --label=after [--functions=<dir>]
//        [--media=new|old] [--env=ANALYSIS_PROFILE:compact] [--ads=a,b] [--repeat=1] [--parallel=3] [--cap=5]
import fs from "node:fs";
import path from "node:path";
import { arg, startHarness, wait } from "./harness.mjs";
import { ADS } from "./real-ads.mjs";
import { committed, startRealAi } from "./real-ai.mjs";
import { score } from "./score-real.mjs";

const label = arg("label", "run"), dir = path.resolve(".iso/bench/real/media"), out = path.resolve(".iso/bench/real/runs"), only = arg("ads")?.split(",");
fs.mkdirSync(out, { recursive: true });
const h = await startHarness({ startAi: startRealAi, aiOptions: { cap: Number(arg("cap", "5")), label }, env: { AI_PROVIDER_CHAIN: "gemini", ...Object.fromEntries((arg("env", "") || "").split(",").filter(Boolean).map((x) => x.split(":"))) } });
const version = arg("media", "new"), jobs = [];
for (let i = 0; i < Number(arg("repeat", "1")); i++) for (const ad of ADS) if (!only || only.includes(ad.id)) jobs.push([ad, i]);
const media = (ad) => {
  if (ad.kind === "text") return null;
  if (ad.kind === "image") return { file: path.join(dir, `${ad.id}.jpg`), ext: "jpg" };
  const m = JSON.parse(fs.readFileSync(path.join(dir, `${ad.id}.${version}.json`), "utf8"));
  return { ...m, file: path.join(dir, `${ad.id}.${m.ext}`), frames: path.join(dir, `${ad.id}.${version}`), wav: path.join(dir, `${ad.id}.wav`) };
};
async function one([ad, round]) {
  const { id } = await h.prepare(ad.id, { ...ad.row, title: ad.id, kind: ad.kind, media: media(ad) });
  const t0 = Date.now();
  const r = await h.trigger(id);
  if (r.status !== 202) throw new Error(`${ad.id}: ${r.status} ${await r.text()}`);
  const s = await h.finished(id), total_ms = Date.now() - t0;
  await wait(600);
  const [{ data: run }, { data: findings }, { data: checks }, { data: transcript }] = await Promise.all([
    h.admin.from("analysis_runs").select("status, error, durations_ms, provider_trace, token_usage, cost_usd, coverage, on_screen_text, fallback_used, llm_model").eq("submission_id", id).order("started_at", { ascending: false }).limit(1).single(),
    h.admin.from("findings").select("rule_code, severity, confidence, evidence_type, evidence_text, evidence_status, t_start, source, explanation_ar, explanation_en, fix_ar, evidence_frame_id").eq("submission_id", id),
    h.admin.from("rule_checks").select("outcome, reason_code, rules(code)").eq("submission_id", id),
    h.admin.from("transcripts").select("segments").eq("submission_id", id).maybeSingle()]);
  const row = { label, ad: ad.id, round, status: s.status, error: s.error_message, overall: s.overall_status, total_ms, run, findings, transcript: transcript?.segments ?? null,
    checks: Object.fromEntries((checks ?? []).map((c) => [c.rules?.code, c.outcome])), at: new Date().toISOString() };
  fs.appendFileSync(path.join(out, `${label}.jsonl`), JSON.stringify(row) + "\n");
  const x = score(row);
  console.log(`${label} ${ad.id.padEnd(30)} ${s.status} ${(total_ms / 1000).toFixed(1)}s ai=${(run.provider_trace ?? []).map((a) => `${a.ok ? "" : "!"}${(a.duration_ms / 1000).toFixed(1)}`).join("+")} $${run.cost_usd} hit=${x.hits.length}/${ad.must.length} miss=${x.missed} false=${x.false_alarms} ${x.facts ?? ""}${s.error_message ? ` ${s.error_message}` : ""}`);
}
try {
  const next = async () => { while (jobs.length) await one(jobs.shift()); };
  await Promise.all(Array.from({ length: Number(arg("parallel", "3")) }, next));
} catch (e) { console.error(String(e), h.log().slice(-1500)); process.exitCode = 1; } finally { await h.stop(); }
console.log(`spent in total $${committed().usd.toFixed(4)}`);
process.exit(process.exitCode ?? 0);
