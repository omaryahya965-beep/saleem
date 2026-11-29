// Before/after tables (Markdown) from two perf-measure.mjs results. Localhost numbers.
//   node scripts/perf-compare.mjs <before.json> <after.json>
import { readFileSync } from "node:fs";

const [a, b] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf8")));
const v = (x) => (x === null || x === undefined ? "—" : x);
const ch = (x, y) => {
  if (typeof x !== "number" || typeof y !== "number" || x === 0) return "";
  const p = Math.round(((y - x) / x) * 100);
  return p === 0 ? "≈" : `${p > 0 ? "+" : ""}${p} %`;
};
const row = (cells) => `| ${cells.join(" | ")} |`;

function pages(title, A, B, keys) {
  console.log(`\n**${title}**\n`);
  console.log(row(["Page", ...keys.map((k) => `${k} (before → after)`)]));
  console.log(row(["---", ...keys.map(() => "---")]));
  for (const p of Object.keys(B ?? {})) {
    if (p.startsWith("journey")) continue;
    const x = A?.[p] ?? {};
    const y = B[p] ?? {};
    console.log(row([`\`${p}\``, ...keys.map((k) => `${v(x[k])} → ${v(y[k])} ${ch(x[k], y[k])}`.trim())]));
  }
}
pages("Cold page loads", a.pages, b.pages, ["app_mounted_ms", "lcp_ms", "cls", "js_gzip_kb_before_mount", "js_files_before_mount", "js_gzip_kb", "js_files", "demo_ready_ms", "api_requests", "i18n_early_keys"]);
if (b.throttled && Object.keys(b.throttled).length)
  pages("Throttled cold loads (150 ms RTT, 1.6 Mbit/s, 4× CPU)", a.throttled, b.throttled, ["fcp_ms", "lcp_ms", "app_mounted_ms", "demo_ready_ms", "js_gzip_kb_before_mount", "js_files_before_mount", "js_files", "cls"]);

function journeys(title, A, B) {
  for (const persona of Object.keys(B ?? {})) {
    const x = A?.[persona];
    const y = B[persona];
    if (!y?.login) continue;
    console.log(`\n**${title}: ${persona}** (time = click → main content rendered; settle = network quiet 500 ms)\n`);
    console.log(row(["Step", "ready ms (before → after)", "settle ms", "API requests", "duplicates", "stuck runs"]));
    console.log(row(["---", "---", "---", "---", "---", "---"]));
    const L = (o) => o?.login ?? {};
    console.log(row(["demo login → home", `${v(L(x).login_to_home_ms)} → ${v(L(y).login_to_home_ms)} ${ch(L(x).login_to_home_ms, L(y).login_to_home_ms)}`, `${v(L(x).login_to_usable_ms)} → ${v(L(y).login_to_usable_ms)}`, `${v(L(x).api_requests)} → ${v(L(y).api_requests)}`, `${v(L(x).duplicate_api_requests)} → ${v(L(y).duplicate_api_requests)}`, `${v(L(x).stuck)} → ${v(L(y).stuck)}`]));
    for (const k of Object.keys(y.steps ?? {})) {
      if (k === "i18n-early") continue;
      const s = x?.steps?.[k] ?? {};
      const t = y.steps[k] ?? {};
      if (t.missing && s.missing) {
        console.log(row([k, "n/a (not available for this persona)", "", "", "", ""]));
        continue;
      }
      const r = (o) => o.ready_ms ?? o.home_ms;
      console.log(row([k, `${v(r(s))} → ${v(r(t))} ${ch(r(s), r(t))}`, `${v(s.settle_ms)} → ${v(t.settle_ms)}`, `${v(s.api_requests)} → ${v(t.api_requests)}`, `${v(s.duplicate_api_requests)} → ${v(t.duplicate_api_requests)}`, `${s.stuck ? "yes" : "—"} → ${t.stuck ? "yes" : "—"}`]));
    }
    const early = y.steps?.["i18n-early"]?.keys ?? [];
    if (early.length) console.log(`\ni18n keys looked up before the app dictionary arrived (after): ${early.join(", ")}`);
  }
}
journeys("Journey", a.journeys, b.journeys);
if (b.throttled?.["journey:owner"]) journeys("Throttled journey", { owner: a.throttled?.["journey:owner"] }, { owner: b.throttled["journey:owner"] });
