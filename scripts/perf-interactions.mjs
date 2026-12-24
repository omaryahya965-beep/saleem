// QA-PERF: how long the page stays blocked after a click (INP: from the input to the next painted frame), on a slow
// device (4x slower CPU), for the heaviest interactions. Prints the median of n runs, and with --trace what the time was
// spent on. One browser page at a time: parallel pages would share the CPU.
//   node scripts/perf-interactions.mjs http://127.0.0.1:4183 [runs=5] [--cpu=4] [--trace] [--out=file.json]
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const base = args.find((a) => a.startsWith("http")) ?? "http://127.0.0.1:4183";
const runs = Number(args.find((a) => /^\d+$/.test(a)) ?? 5);
const cpu = Number(opt("cpu", 4));
const TRACE = args.includes("--trace");
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "ar-SA", ignoreHTTPSErrors: true });
const page = await context.newPage();
page.setDefaultTimeout(20000);
await page.addInitScript(() => {
  window.__ev = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.interactionId && window.__ev.push(e.duration))).observe({ type: "event", buffered: true, durationThreshold: 16 });
});
await page.goto(`${base}/login`);
await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
await page.getByTestId("demo-open").click();
const owner = page.getByTestId("demo-enter-owner");
if (!(await owner.isVisible())) await page.getByTestId("demo-advanced-toggle").click();
await owner.click();
await page.waitForURL("**/dashboard");
await page.locator("main h1").first().waitFor();
await page.waitForLoadState("networkidle");
const cdp = await context.newCDPSession(page);
const nav = (k) => page.locator(`[data-testid=app-sidebar] [data-testid=nav-${k}]`).first();
const tab = (name) => page.getByRole("tab", { name, exact: true });
const settle = async () => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 300))));
};
const openAd = async () => {
  await nav("promotions").click();
  await page.locator("main a[href^='/promotions/']").first().click();
  await tab("التحليل").or(page.getByRole("tab").first()).first().waitFor();
};
const CASES = {
  "open the rulebook": [async () => { await nav("dashboard").click(); await page.waitForURL("**/dashboard"); }, () => nav("rules").click()],
  "rulebook: choose a category": [async () => { await nav("rules").click(); await page.getByTestId("rb-cat-all").click(); }, () => page.locator("[data-testid^=rb-cat-]").nth(2).click()],
  "rulebook: type in the search": [async () => { await nav("rules").click(); await page.locator("main input[type=search]").fill(""); }, () => page.locator("main input[type=search]").press("S")],
  "advertisement: information tab": [openAd, () => tab("المعلومات").click()],
  "advertisement: analysis tab": [async () => { await openAd(); await tab("المعلومات").click(); }, () => page.getByRole("tab").first().click()],
  "open an advertisement": [async () => { await nav("promotions").click(); await page.waitForURL("**/promotions"); }, () => page.locator("main a[href^='/promotions/']").first().click()],
  "open the advertisements": [async () => { await nav("dashboard").click(); await page.waitForURL("**/dashboard"); }, () => nav("promotions").click()],
};
const rows = [];
const only = opt("only", "");
for (const [name, [before, act]] of Object.entries(CASES)) {
  if (only && !name.includes(only)) continue;
  await before(); await settle(); await act(); await settle(); // code and data are loaded once, so only the click is measured
  const got = [];
  let parts = "";
  for (let i = 0; i < runs; i++) {
    await before();
    await settle();
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    await page.evaluate(() => (window.__ev.length = 0));
    const trace = TRACE && i === runs - 1;
    if (trace) await browser.startTracing(page, { categories: ["devtools.timeline"] });
    await act();
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 250))));
    if (trace) {
      const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
      const sum = {};
      for (const e of traceEvents) if (e.ph === "X" && ["FunctionCall", "EvaluateScript", "UpdateLayoutTree", "Layout", "Paint", "PrePaint", "Layerize", "Commit", "RunMicrotasks", "MajorGC", "MinorGC"].includes(e.name)) sum[e.name] = (sum[e.name] ?? 0) + e.dur / 1000;
      parts = Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join(", ");
    }
    got.push(Math.max(0, ...(await page.evaluate(() => window.__ev))));
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  }
  rows.push({ interaction: name, n: runs, median_ms: median(got), worst_ms: Math.max(...got), ...(parts ? { parts } : {}) });
}
await browser.close();
console.table(rows.map(({ parts, ...r }) => r));
for (const r of rows) if (r.parts) console.log(r.interaction, "→", r.parts);
if (opt("out")) writeFileSync(opt("out"), JSON.stringify({ base, cpu, runs, rows }, null, 1));
