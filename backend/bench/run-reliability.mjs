// Reliability of the analysis with the real function code (Round 4): what a double click, a cancellation, a lost worker,
// a slow upload, a hanging or overloaded provider and an unchanged recording really do. Simulated provider, isolated stack.
//   node scripts/isolated-stack.mjs run -- node backend/bench/run-reliability.mjs [--cases=double,cancel,…] [--port=54900]
import { arg, startHarness, wait } from "./harness.mjs";

const h = await startHarness({ env: { AI_PROVIDER_CHAIN: "gemini" } });
const ops = () => h.ai.state.calls.map((c) => c.op);
const count = (op) => ops().filter((o) => o === op).length;
const runs = async (id) => (await h.admin.from("analysis_runs").select("id, status, error, durations_ms, fallback_used, step_outputs, llm_model, asr_model").eq("submission_id", id).order("started_at")).data;
const findings = async (id) => (await h.admin.from("findings").select("id", { count: "exact", head: true }).eq("submission_id", id)).count;
const until = async (fn, ms = 60_000) => { for (const t = Date.now(); !(await fn()); await wait(40)) if (Date.now() - t > ms) throw new Error("condition not reached"); };
const V = "v05-480-slides";
let failed = 0;
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name} ${JSON.stringify(detail)}`); };

const CASES = {
  async double() {
    const { id } = await h.prepare(V);
    const answers = await Promise.all([1, 2, 3].map(() => h.trigger(id).then((r) => r.json())));
    const s = await h.finished(id);
    check("three simultaneous starts: one analysis", s.status === "done" && count("transcription") === 1 && count("analysis") === 1 && (await runs(id)).length === 1, { answers: answers.map((a) => a.status), ops: ops() });
    const again = await (await h.trigger(id)).json();
    check("starting a finished check again does nothing", again.status === "done" && h.ai.state.calls.length === 2, again);
  },
  async cancel() {
    const a = await h.prepare(V);
    await h.trigger(a.id);
    await until(() => count("transcription") === 1);
    const c = await h.user.rpc("cancel_submission", { _sid: a.id });
    await wait(6000);
    const s = await h.status(a.id);
    check("cancelled while transcribing: no analysis request, stays cancelled", !c.error && s.status === "failed" && s.error_message === "cancelled_by_user" && count("analysis") === 0, { s, ops: ops() });
    // Cancelled just before the provider answers with an error: closed as cancelled, not left open.
    h.ai.state.calls = []; h.ai.state.script = [{ op: "analysis", action: "slow", ms: 3000, fail: true }];
    const e = await h.prepare("text");
    await h.trigger(e.id);
    await until(() => count("analysis") === 1);
    await h.user.rpc("cancel_submission", { _sid: e.id });
    await wait(5000);
    const { data: use } = await h.admin.from("ai_usage").select("status, failure").eq("ref_id", e.id);
    check("cancelled, then the provider fails: closed as cancelled", (await h.status(e.id)).error_message === "cancelled_by_user" && (await runs(e.id))[0].error === "cancelled_by_user" && use.every((u) => u.status !== "reserved"), { use, run: (await runs(e.id)).map((x) => [x.status, x.error]) });
    h.ai.state.calls = [];
    const b = await h.prepare("text");
    await h.trigger(b.id);
    await until(() => count("analysis") === 1);
    await h.user.rpc("cancel_submission", { _sid: b.id });
    await wait(8000);
    const t = await h.status(b.id);
    check("cancelled while analysing: never shown as done, no findings", t.status === "failed" && t.error_message === "cancelled_by_user" && (await findings(b.id)) === 0, { t, run: (await runs(b.id)).map((r) => [r.status, r.error]) });
  },
  async overtaken2() {
    // The same during the transcription, with the first worker's provider call ending in an error.
    h.ai.state.script = [{ op: "transcription", action: "slow", ms: 16_000, fail: true }];
    const { id } = await h.prepare(V);
    await h.trigger(id);
    await until(() => count("transcription") === 1);
    await h.user.rpc("cancel_submission", { _sid: id }); await h.user.rpc("retry_submission", { _sid: id });
    await h.trigger(id);
    const s = await h.finished(id);
    await wait(500);
    const look = async () => JSON.stringify([await runs(id), await findings(id), (await h.admin.from("transcripts").select("segments").eq("submission_id", id).single()).data]);
    const before = await look();
    await until(() => h.log().includes("pipeline_superseded"), 40_000);
    await wait(700);
    const after = await look(); let i = 0; while (i < before.length && before[i] === after[i]) i++;
    check("an overtaken transcription leaves run, transcript and findings alone", s.status === "done" && before === after, { s: s.status, ops: ops(), ...(before === after ? {} : { before: before.slice(Math.max(0, i - 80), i + 160), after: after.slice(Math.max(0, i - 80), i + 160) }) });
  },
  async late() {
    const v = await h.prepare(V, { original: false });
    const t0 = Date.now();
    await h.trigger(v.id);
    await wait(16_000);
    const during = await h.status(v.id);
    await v.sendOriginal();
    const s = await h.finished(v.id);
    check("original still uploading: the report waits for it, then appears", during.status === "analyzing" && during.progress === 95 && s.status === "done", { during, s: s.status, ms: Date.now() - t0 });
  },
  async lost() {
    const v = await h.prepare(V, { original: false });
    const mail = async () => (await h.admin.from("notifications").select("id", { count: "exact", head: true }).eq("submission_id", v.id)).count;
    await h.trigger(v.id);
    let s;
    await until(async () => (s = await h.status(v.id)).status === "queued" || s.status === "failed", 70_000);
    await wait(500);
    const usage = async () => (await h.admin.from("ai_usage").select("status, est_cost_usd").eq("ref_id", v.id)).data;
    check("original takes too long: the check waits with a note, nobody is told it failed", s.status === "queued" && s.error_message === "code:upload_incomplete" && (await mail()) === 0, { s, usage: await usage() });
    const waiting = await usage();
    check("while it waits: no finding can be read, what was spent is noted", (await findings(v.id)) === 0 && waiting.length === 1 && waiting[0].status === "reserved" && waiting[0].est_cost_usd > 0, { findings: await findings(v.id), waiting });
    h.ai.state.calls = [];
    await v.sendOriginal();
    await h.trigger(v.id);
    const again = await h.finished(v.id);
    await wait(500);
    const rows = await usage();
    check("it arrives later: the report follows without a second paid request, counted once", again.status === "done" && again.error_message === null && h.ai.state.calls.length === 0 && (await runs(v.id)).length === 1 && (await findings(v.id)) === 3 && (await mail()) === 1 && rows.length === 1 && rows[0].status === "succeeded", { again: again.status, ops: ops(), rows });
  },
  async abandoned() {
    // Tried again long after its creation, and the original never came: no report is possible, so nothing is paid.
    const v = await h.prepare(V, { original: false });
    await h.admin.from("submissions").update({ created_at: new Date(Date.now() - 20 * 60_000).toISOString() }).eq("id", v.id);
    await h.trigger(v.id);
    let s;
    await until(async () => (s = await h.status(v.id)).status === "failed", 15_000);
    await wait(500);
    const { data: use } = await h.admin.from("ai_usage").select("status").eq("ref_id", v.id);
    check("original never came: closed with the reason, no AI request, nothing counted", s.error_message === "code:upload_incomplete" && h.ai.state.calls.length === 0 && use.every((u) => u.status === "released"), { s, ops: ops(), use });
  },
  async overtaken() {
    // The first worker's model answers late; meanwhile the person cancels and tries again.
    h.ai.state.script = [{ op: "analysis", action: "slow", ms: 14_000 }];
    const { id } = await h.prepare("text");
    await h.trigger(id);
    await until(() => count("analysis") === 1);
    const c = await h.user.rpc("cancel_submission", { _sid: id }), r = await h.user.rpc("retry_submission", { _sid: id });
    // The old worker still looks alive for 45 s only when the check is not queued; a retry queues it.
    const answer = await (await h.trigger(id)).json();
    const s = await h.finished(id);
    const before = await findings(id);
    await until(() => h.log().includes("pipeline_superseded"), 25_000);
    await wait(500);
    const t = await h.status(id);
    check("a worker that was overtaken stops: the finished report is untouched", !c.error && !r.error && answer.status === "accepted" && s.status === "done" && t.status === "done" && before === 3 && (await findings(id)) === 3 && (await runs(id)).every((x) => x.status === "done"), { answer: answer.status, t, before, runs: (await runs(id)).map((x) => [x.status, x.error]) });
  },
  async reuse() {
    const a = await h.prepare(V);
    await h.trigger(a.id); await h.finished(a.id);
    const { data: first } = await h.admin.from("submissions").select("promotion_id").eq("id", a.id).single();
    const { data: t1 } = await h.admin.from("transcripts").select("segments").eq("submission_id", a.id).single();
    h.ai.state.calls = [];
    const b = await h.prepare(V, { parent_id: a.id, promotion_id: first.promotion_id, caption: "وصف جديد بالكامل #إعلان" });
    await h.trigger(b.id);
    const s = await h.finished(b.id);
    const { data: t2 } = await h.admin.from("transcripts").select("segments").eq("submission_id", b.id).single();
    check("new caption, same recording: transcript reused, analysis repeated", s.status === "done" && count("transcription") === 0 && count("analysis") === 1 && JSON.stringify(t1.segments) === JSON.stringify(t2.segments), { ops: ops() });
    h.ai.state.calls = [];
    const c = await h.prepare(V, { caption: "وصف" });
    await h.trigger(c.id); await h.finished(c.id);
    check("the same recording in another advertisement is transcribed again", count("transcription") === 1, { ops: ops() });
  },
  async overload() {
    h.ai.state.script = [{ op: "analysis", action: "503" }];
    const { id } = await h.prepare("text");
    await h.trigger(id);
    const s = await h.finished(id);
    await wait(500); // the provider trace is saved right after «done»
    const [r] = await runs(id);
    check("first model overloaded: the next one answers at once", s.status === "done" && r.fallback_used && count("analysis") === 2, { s: s.status, ops: ops(), run: { ...r, step_outputs: undefined } });
  },
  async hang() {
    h.ai.state.script = [{ op: "transcription", action: "hang" }];
    const { id } = await h.prepare(V);
    const t0 = Date.now();
    await h.trigger(id);
    const s = await h.finished(id);
    check("transcription that hangs: given up after 45 s, the fallback answers", s.status === "done" && count("transcription") === 2 && Date.now() - t0 < 60_000, { ms: Date.now() - t0 });
  },
  async crash() {
    const { id } = await h.prepare(V);
    await h.trigger(id);
    await until(() => count("analysis") === 1);
    h.stopFunction();
    h.ai.state.calls = [];
    await h.startFunction();
    const early = await (await h.trigger(id)).json();
    await wait(46_000);
    await h.trigger(id);
    const s = await h.finished(id);
    check("worker lost during the analysis: taken over after 45 s, the transcript is kept", early.status === "running" && s.status === "done" && count("transcription") === 0 && count("analysis") === 1 && (await runs(id)).length === 1, { early: early.status, ops: ops() });
  },
};
try {
  for (const name of arg("cases", Object.keys(CASES).join(",")).split(",")) { h.ai.state.calls = []; h.ai.state.script = []; await CASES[name](); }
} catch (e) { failed++; console.error(String(e), h.log().slice(-1200)); } finally { await h.stop(); }
process.exit(failed ? 1 : 0);
