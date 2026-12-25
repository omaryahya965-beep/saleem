// Budget gateway to the REAL Gemini API (Round 4 validation; paid). SALEEM's own code talks to it as if it were Google
// (GOOGLE_GEMINI_BASE_URL); it forwards the unchanged request and enforces the owner's hard limit:
//   - before a request leaves, its WORST CASE (over-estimated input + the full output limit, at list price) must fit into
//     what is left after everything already spent and everything still running; otherwise it is refused, not sent;
//   - the ledger is a file shared by all runs, so the limit is a total. A request whose cost is unknown counts in full.
// The key is read here from the git-ignored functions/.env and never logged or handed to the code under test.
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const DIR = path.resolve(".iso/bench/real"), LEDGER = path.join(DIR, "ledger.jsonl"), LOCK = path.join(DIR, "lock");
const HARD_CAP_USD = 5; // owner's approval of 2026-12-25; a run can only ask for less
// USD per million tokens (official pricing page, checked 2026-12-25; output includes thinking).
const PRICES = {
  "gemini-3.6-flash": [0.75, 3.75, 0.075], "gemini-3.8-flash": [0.75, 3.75, 0.075], "gemini-3.1-flash-lite": [0.5, 1.5, 0.05],
  "gemini-3.8-flash-tts": [0.5, 9, 0.5],
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = () => (fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
/** What counts against the limit: final costs, and the worst case of everything without a final cost. */
export function committed(rows = read()) {
  const last = new Map();
  for (const r of rows) last.set(r.id, { ...last.get(r.id), ...r });
  return { usd: [...last.values()].reduce((n, r) => n + (r.usd ?? r.worst), 0), requests: last.size, open: [...last.values()].filter((r) => r.usd === undefined).length };
}
async function locked(fn) {
  for (;;) { try { fs.mkdirSync(LOCK); break; } catch { await wait(15); } }
  try { return fn(); } finally { fs.rmdirSync(LOCK); }
}
const key = () => {
  const line = fs.readFileSync(path.resolve("backend/supabase/functions/.env"), "utf8").split(/\r?\n/).find((l) => l.startsWith("GEMINI_API_KEY="));
  const k = line?.slice(15).trim().replace(/^["']|["']$/g, "");
  if (!k) throw new Error("no Gemini key configured");
  return k;
};

/** One request, admitted against the limit, forwarded, priced from the usage Google reports. */
export async function send(model, method, raw, { cap = HARD_CAP_USD, label = "" } = {}) {
  const price = PRICES[model];
  if (!price) return { status: 403, text: JSON.stringify({ error: { code: 403, message: `no approved price for ${model}`, status: "PERMISSION_DENIED" } }) };
  const body = JSON.parse(raw.toString("utf8")), parts = (body.contents ?? []).flatMap((c) => c.parts ?? []);
  let input = JSON.stringify({ ...body, contents: parts.map((p) => p.text ?? "") }).length / 1.5; // generous: Arabic needs fewer
  for (const p of parts) if (p.inlineData) input += /^image/.test(p.inlineData.mimeType) ? 1400 : (p.inlineData.data.length * 0.75 / 32_000) * 40 + 100;
  const out = body.generationConfig?.maxOutputTokens ?? 8192;
  const worst = (input * price[0] + out * price[1]) / 1e6, id = randomUUID().slice(0, 8);
  const images = parts.filter((p) => /^image/.test(p.inlineData?.mimeType ?? "")).length;
  const ok = await locked(() => {
    if (committed().usd + worst > Math.min(cap, HARD_CAP_USD)) return false;
    fs.appendFileSync(LEDGER, JSON.stringify({ id, at: new Date().toISOString(), label, model, op: parts.some((p) => /^(audio|video)/.test(p.inlineData?.mimeType ?? "")) ? "transcription" : /tts/.test(model) ? "speech" : "analysis", images, worst }) + "\n");
    return true;
  });
  if (!ok) return { status: 402, text: JSON.stringify({ error: { code: 402, message: "benchmark budget reached", status: "FAILED_PRECONDITION" } }) };
  const t0 = performance.now();
  let status = 502, text = "", usage = null;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:${method}`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key() }, body: raw });
    status = r.status; text = await r.text();
    usage = r.ok ? JSON.parse(text).usageMetadata : null;
  } catch { text = JSON.stringify({ error: { code: 502, message: "gateway: no answer", status: "UNAVAILABLE" } }); }
  const ms = Math.round(performance.now() - t0);
  const tokens = usage ? { in: usage.promptTokenCount ?? 0, out: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0), cached: usage.cachedContentTokenCount ?? 0, thinking: usage.thoughtsTokenCount ?? 0 } : null;
  // Cached input is counted at the full price: never less than the bill. Refused requests (4xx, 5xx with an answer) are free.
  const usd = tokens ? (tokens.in * price[0] + tokens.out * price[1]) / 1e6 : status !== 502 ? 0 : undefined;
  await locked(() => fs.appendFileSync(LEDGER, JSON.stringify({ id, status, ms, tokens, usd }) + "\n"));
  return { status, text, ms, tokens, usd };
}

/** Same interface as startMockAi (state.calls), so the harness can use either. */
export function startRealAi(port, _scale, { cap, label } = {}) {
  fs.mkdirSync(DIR, { recursive: true });
  const state = { calls: [], script: [] };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks), m = /models\/([^:]+):(\w+)/.exec(req.url);
    const call = { op: "?", model: m[1], sha: createHash("sha256").update(raw).digest("hex").slice(0, 16), at: Date.now(), ms: 0, images: 0, input: 0, output: 0 };
    state.calls.push(call);
    const r = await send(m[1], m[2], raw, { cap, label });
    Object.assign(call, { ms: r.ms ?? 0, status: r.status, input: r.tokens?.in ?? 0, output: r.tokens?.out ?? 0 });
    if (res.destroyed) return;
    res.writeHead(r.status, { "content-type": "application/json" });
    res.end(r.text);
  });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r({ state, close: () => { server.closeAllConnections(); server.close(); } })));
}
if (process.argv[1]?.endsWith("real-ai.mjs")) { const c = committed(); console.log(`spent (worst case for open ones) $${c.usd.toFixed(4)} of $${HARD_CAP_USD}, ${c.requests} requests, ${c.open} without a final cost`); }
