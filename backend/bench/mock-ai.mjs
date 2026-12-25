// Simulated Gemini endpoint (Round 4 benchmark). It speaks the real REST contract, so SALEEM's own adapter, chain,
// validation and ledger run unchanged, and it never leaves this computer. Results measured with it are SIMULATED:
// they prove how the pipeline schedules its work, not how fast or accurate a provider is.
//
// Latency model, fitted to the recorded real runs of 2026-11-29 (gemini-3.6-flash, backend/eval/results/live):
//   analysis       1.2 s + input_tokens / 15,000 per s + output_tokens / 210 per s   (text ad 7.2 s, video 11.4 s)
//   transcription  2.0 s + 0.2 s per audio second, capped at 11 s                     (12–22 s clips: 3.3–10.6 s)
import { createHash } from "node:crypto";
import http from "node:http";

const RULE = /^- ([A-Z0-9][A-Z0-9-]+) · /gm;
export const tokens = (s) => Math.ceil(s.length / 3.2);
const FRAME_TOKENS = 1100; // measured: one 768 px image added ≈1,100 input tokens (L02, 2026-11-29)
const REASON = "No statement or visual element in the supplied material indicates a breach of this requirement.";

/** The answer of a careful model for the synthetic clip: every rule answered, two findings, on-screen text per frame. */
function analysisAnswer(text, frames, schema) {
  const codes = [...new Set([...text.matchAll(RULE)].map((m) => m[1]))];
  const compact = JSON.stringify(schema ?? {}).includes("passed_rules");
  const failed = codes.filter((c) => c === "COM-01" || c === "MAW-02");
  const finding = (rule_code) => ({
    rule_code, finding_type: "potential_risk", severity: "warning", confidence: 0.6,
    evidence: { modality: "caption", quote: "شاي الأعشاب", t_start: null, t_end: null, page: null },
    explanation_ar: "تذكر العبارة أثراً صحياً للمنتج دون دليل ظاهر في الإعلان نفسه.", explanation_en: "The phrase states a health effect of the product without visible proof in the advertisement.",
    missing_information_ar: null, suggested_fix_ar: "احذف العبارة أو أضف مصدرها المعتمد بخط واضح.", suggested_fix_en: "Remove the phrase or add its approved source in clear type.",
  });
  const SCENES = ["شاي الأعشاب الطبيعي", "طعم غني وتغليف جديد", "خصم 20% لفترة محدودة", "اطلب الآن من المتجر", "توصيل خلال يومين"];
  const seen = new Set();
  const ocr = frames.flatMap((t) => { const s = Math.floor(t / 3); if (seen.has(s)) return []; seen.add(s); return [{ t, page: null, text: SCENES[s % 5] }]; });
  const base = { schema_version: 2, classification: { is_advertisement: "yes", language: "ar", detected_product_type: "tea" }, signals: [], ocr, claims_detected: ["خصم 20%"] };
  const findings = failed.map(finding);
  return compact
    ? { ...base, passed_rules: codes.filter((c) => !failed.includes(c)), rule_results: failed.map((rule_code) => ({ rule_code, outcome: "failed", reason: "" })), findings }
    : { ...base, rule_results: codes.map((rule_code) => ({ rule_code, outcome: failed.includes(rule_code) ? "failed" : "passed", reason: REASON })), findings };
}
function transcriptAnswer(seconds) {
  const lines = ["هلا والله يا جماعة", "اليوم بجرب لكم شاي جديد", "صراحة طعمه حلو وريحته تجنن", "استخدموا كود سليم 20 والرابط في البايو", "اطلبوا الحين قبل لا يخلص"];
  const segments = [];
  for (let t = 0, i = 0; t + 3 <= Math.min(seconds, 90); t += 3, i++) segments.push({ start: t, end: t + 2.8, text: lines[i % 5], uncertain: false });
  return { segments, requires_human_review: false };
}

/** scale: 1 = the fitted latency; 0 = answer at once. */
export function startMockAi(port, scale = 1) {
  const state = { scale, calls: [], script: [] };
  const server = http.createServer(async (req, res) => {
    const t0 = performance.now();
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const model = /models\/([^:]+):/.exec(req.url)?.[1] ?? "?";
    const body = JSON.parse(raw.toString("utf8") || "{}");
    const parts = (body.contents ?? []).flatMap((c) => c.parts ?? []);
    const audio = parts.find((p) => /^(audio|video)\//.test(p.inlineData?.mimeType ?? ""));
    const text = parts.map((p) => p.text ?? "").join("\n");
    const system = (body.systemInstruction?.parts ?? []).map((p) => p.text ?? "").join("\n");
    const images = parts.filter((p) => p.inlineData && !audio).length;
    const op = audio ? "transcription" : "analysis";
    let input, answer, ms;
    if (audio) {
      const seconds = (audio.inlineData.data.length * 0.75 - 44) / 32000;
      answer = transcriptAnswer(seconds);
      input = tokens(text + system) + Math.round(seconds * 32);
      ms = Math.min(11_000, 2000 + 200 * seconds);
    } else {
      const times = [...text.matchAll(/^Frame at ([\d.]+) seconds/gm)].map((m) => Number(m[1]));
      answer = analysisAnswer(text, times, body.generationConfig?.responseJsonSchema ?? body.generationConfig?.responseSchema);
      input = tokens(text + system) + images * FRAME_TOKENS;
      ms = 0;
    }
    const out = JSON.stringify(answer), output = tokens(out);
    if (!audio) ms = 1200 + (input / 15_000) * 1000 + (output / 210) * 1000;
    // Scripted behaviour for reliability cases: { op, action: "hang" | "503" | "slow", ms }, used once each in order.
    const i = state.script.findIndex((s) => s.op === op);
    const step = i >= 0 ? state.script.splice(i, 1)[0] : null;
    const call = { op, model, images, bytes: raw.length, input, output, sha: createHash("sha256").update(raw).digest("hex").slice(0, 16), at: Date.now(), ms: 0, action: step?.action ?? "ok" };
    state.calls.push(call);
    if (step?.action === "503") { res.writeHead(503, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: 503, message: "The model is overloaded.", status: "UNAVAILABLE" } })); return; }
    if (step?.action === "hang") { res.on("close", () => { call.ms = Math.round(performance.now() - t0); }); return; }
    await new Promise((r) => setTimeout(r, step?.ms ?? ms * state.scale));
    call.ms = Math.round(performance.now() - t0);
    if (step?.fail) { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { code: 400, message: "Invalid argument", status: "INVALID_ARGUMENT" } })); return; }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: out }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: input, candidatesTokenCount: output, thoughtsTokenCount: 0 } }));
  });
  return new Promise((r) => server.listen(port, "127.0.0.1", () => r({ state, close: () => { server.closeAllConnections(); server.close(); } })));
}
