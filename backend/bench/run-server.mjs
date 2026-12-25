// Server half of the analysis, measured with the real function code (Round 4). SIMULATED provider and network:
//   node scripts/isolated-stack.mjs run -- node backend/bench/run-server.mjs --functions=<dir> [--label=after]
//        [--rtt=250,5] [--clips=a,b|text|image] [--repeat=1] [--env=KEY:value] [--out=file.json]
// Writes per case: total ms, provider time, database/storage round trips, provider calls, tokens, and the result.
import fs from "node:fs";
import { arg, startHarness, wait } from "./harness.mjs";

const rtts = arg("rtt", "250,5").split(",").map(Number);
const cases = arg("clips", "text,image,v15-720-slides,v30-1080-live,v60-720-live").split(",");
const label = arg("label", "run");
const h = await startHarness({ scale: Number(arg("ai-scale", "1")), env: Object.fromEntries((arg("env", "") || "").split(",").filter(Boolean).map((x) => x.split(":"))) });
const results = [];
try {
  // The first call compiles and warms the function; it is not recorded.
  for (const [round, plan] of [[-1, ["text"]], ...Array.from({ length: Number(arg("repeat", "1")) }, (_, i) => [i, cases])]) {
    for (const rtt of round < 0 ? [0] : rtts) for (const name of plan) {
      h.proxy.state.rtt = 0;
      const { id } = await h.prepare(name);
      h.proxy.state.rtt = rtt; h.proxy.state.requests = []; h.ai.state.calls = [];
      const t0 = Date.now();
      const r = await h.trigger(id);
      const accepted = Date.now() - t0;
      if (r.status !== 202) throw new Error(`${name}: ${r.status} ${await r.text()}`);
      const sub = await h.finished(id);
      const total = Date.now() - t0;
      const requests = h.proxy.state.requests.slice();
      await wait(6 * rtt + 300);
      if (round < 0) continue;
      const [{ data: run }, { count: findings }, { count: checks }] = await Promise.all([
        h.admin.from("analysis_runs").select("durations_ms, cost_usd, frames_count, coverage").eq("submission_id", id).order("started_at", { ascending: false }).limit(1).single(),
        h.admin.from("findings").select("id", { count: "exact", head: true }).eq("submission_id", id), h.admin.from("rule_checks").select("id", { count: "exact", head: true }).eq("submission_id", id)]);
      const count = (p) => requests.filter((x) => x.kind.startsWith(p)).length;
      const calls = h.ai.state.calls, ms = (op) => calls.filter((c) => c.op === op).map((c) => c.ms), sum = (k) => calls.reduce((n, c) => n + c[k], 0);
      const row = {
        label, case: name, rtt, round, status: sub.status, error: sub.error_message, overall: sub.overall_status, total_ms: total, accepted_ms: accepted,
        ai_ms: { transcription: ms("transcription"), analysis: ms("analysis") }, round_trips: { db: count("db:"), frames: count("storage:frame"), storage: count("storage:other"), auth: count("auth") },
        // Fingerprint of each complete request (instructions, rules, schema, settings, media): equal = the model gets the same.
        requests: calls.map((c) => `${c.op}:${c.sha}`), images_sent: sum("images"), tokens_in: sum("input"), tokens_out: sum("output"), cost_usd: run.cost_usd, frames: run.frames_count, findings, rule_checks: checks, coverage: run.coverage?.status, durations: run.durations_ms,
      };
      results.push(row);
      console.log(`${label} ${name.padEnd(16)} rtt=${String(rtt).padStart(3)} total=${total} ai=${JSON.stringify(row.ai_ms)} rt=${JSON.stringify(row.round_trips)} img=${row.images_sent} tok=${row.tokens_in}/${row.tokens_out} $${row.cost_usd} ${sub.status}/${sub.overall_status} ${row.requests.join(" ")} f=${findings} rc=${checks} cov=${row.coverage}`);
    }
  }
  if (arg("out")) fs.writeFileSync(arg("out"), JSON.stringify(results, null, 1));
} catch (e) {
  console.error(String(e), h.log().slice(-1500));
  process.exitCode = 1;
} finally { await h.stop(); }
process.exit(process.exitCode ?? 0);
