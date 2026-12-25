// Scores the recorded real-AI runs against the correct answers of real-ads.mjs.
//   node backend/bench/score-real.mjs before after compact
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { ADS } from "./real-ads.mjs";
const byId = new Map(ADS.map((a) => [a.id, a]));
const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
/** Word error rate: changed, missing and added words over the words really spoken. */
export function wer(said, heard) {
  const a = norm(said).split(" "), b = norm(heard).split(" ").filter(Boolean);
  let row = b.map((_, i) => i + 1); row.unshift(0);
  a.forEach((w, i) => { const next = [i + 1]; b.forEach((x, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (w === x ? 0 : 1)))); row = next; });
  return row.at(-1) / a.length;
}
const plain = (s) => s.replace(/[\u064B-\u065F\u0670]/g, "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
export function score(r) {
  const ad = byId.get(r.ad), found = new Set((r.findings ?? []).map((f) => f.rule_code));
  const heard = plain((r.transcript ?? []).map((s) => s.text).join(" ")), facts = ad.facts?.filter(([, re]) => re.test(heard)).length;
  return { hits: ad.must.filter((c) => found.has(c)), missed: ad.must.filter((c) => !found.has(c)), false_alarms: ad.mustNot.filter((c) => found.has(c)), facts: ad.facts ? `facts=${facts}/${ad.facts.length} wer=${(wer(ad.say, heard) * 100).toFixed(0)}%` : null, factN: facts ?? 0, wer: ad.say ? wer(ad.say, heard) : null };
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const med = (x) => { const s = x.filter((v) => v != null).sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
  const sec = (x) => (x == null ? "-" : (x / 1000).toFixed(1)), all = {};
  for (const label of process.argv.slice(2)) all[label] = fs.readFileSync(`.iso/bench/real/runs/${label}.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  for (const ad of ADS) for (const [label, rows] of Object.entries(all)) {
    const r = rows.filter((x) => x.ad === ad.id); if (!r.length) continue;
    const d = r.map((x) => x.run.durations_ms), s = r.map(score), sum = (k) => s.reduce((n, x) => n + x[k].length, 0), t = r.map((x) => (x.run.provider_trace ?? []).reduce((n, a) => n + a.duration_ms, 0));
    console.log([ad.id.padEnd(29), label.padEnd(9), `n=${r.length}`, `total=${sec(med(r.map((x) => x.total_ms)))}`, `asr=${sec(med(d.map((x) => x.transcribe)))}`, `llm=${sec(med(d.map((x) => x.llm)))}`, `notAI=${sec(med(r.map((x, i) => x.total_ms - t[i])))}`, `rules=${med(d.map((x) => x.deterministic))}ms`, `$${med(r.map((x) => x.run.cost_usd))?.toFixed(5)}`, `tok=${med(r.map((x) => x.run.token_usage?.input_tokens))}/${med(r.map((x) => x.run.token_usage?.output_tokens))}`, `found ${sum("hits")}/${ad.must.length * r.length}`, `missed ${[...new Set(s.flatMap((x) => x.missed))]}`, `false ${sum("false_alarms")} ${[...new Set(s.flatMap((x) => x.false_alarms))]}`, s[0].facts ? `facts ${s.reduce((n, x) => n + x.factN, 0)}/${ad.facts.length * r.length} wer ${(med(s.map((x) => x.wer)) * 100).toFixed(0)}%` : ""].join(" "));
  }
  for (const [label, rows] of Object.entries(all)) {
    const s = rows.map(score), must = rows.reduce((n, r) => n + byId.get(r.ad).must.length, 0), hits = s.reduce((n, x) => n + x.hits.length, 0), wrong = s.reduce((n, x) => n + x.false_alarms.length, 0), neg = rows.reduce((n, r) => n + byId.get(r.ad).mustNot.length, 0);
    const f = rows.flatMap((r) => r.findings ?? []), full = rows.filter((r) => r.run.coverage?.status === "complete").length;
    console.log(`\n${label}: runs ${rows.length}, done ${rows.filter((r) => r.status === "done").length}, found ${hits}/${must}, false alarms ${wrong} in ${neg}, coverage complete ${full}, findings ${f.length}, with verified quote ${f.filter((x) => x.evidence_status === "verified").length}, statuses ${JSON.stringify(f.reduce((o, x) => ({ ...o, [x.evidence_status]: (o[x.evidence_status] ?? 0) + 1 }), {}))}, cost $${rows.reduce((n, r) => n + (r.run.cost_usd ?? 0), 0).toFixed(4)}`);
  }
}
