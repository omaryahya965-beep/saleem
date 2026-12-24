// QA/PERF: how long real users wait for DATA (not for a skeleton), on a production build behind production-like latency.
//   1. node scripts/perf-latency-proxy.mjs
//   2. node scripts/isolated-stack.mjs run -- node scripts/perf-journeys.mjs --build <outDir>
//   3. node scripts/perf-build-iso.mjs --preview <outDir> 3300
//   4. node scripts/perf-journeys.mjs http://localhost:3300 <out.json> [runs=5] [--only=owner,individual] [--human] [--login]
// --login: only the two demo sign-ins. --human: 2 s on the home screen after signing in and 250 ms of pointing before each click (measured from the click).
// Without it every click lands the moment the previous screen finished: the worst case, nothing can be prepared.
// Per step: complete_ms (click or navigation → the last time the text or elements of <main> changed: the reader has
// everything), first_ms (first moment without a skeleton in <main>; optimistic, some screens show headings before data),
// API requests, duplicates, waves (longest chain of requests that waited for one another), API kilobytes. p50 / p95.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
if (args[0] === "--build") {
  if (process.env.SALEEM_ISO !== "1") throw new Error("run through scripts/isolated-stack.mjs run --");
  const out = path.resolve(args[1]);
  const env = { ...process.env, VITE_SUPABASE_URL: "https://localhost:54499", VITE_SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_LOCAL_ANON_KEY, VITE_DEMO_MODE: "true", RAYON_NUM_THREADS: "4", ...(args[2] ? { SALEEM_BUNDLE_REPORT: path.resolve(args[2]) } : {}) };
  const r = spawnSync("npx", ["vite", "build", "--outDir", `"${out}"`, "--emptyOutDir"], { cwd: "frontend", stdio: "inherit", shell: true, env });
  process.exit(r.status ?? 1);
}
const { chromium } = await import("@playwright/test");
const [base, outFile, runsArg] = args.filter((a) => !a.startsWith("--"));
const RUNS = Number(runsArg ?? 5);
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",") ?? ["owner", "individual"];
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(base ?? "")) throw new Error("local preview only");

const HUMAN = args.includes("--human");
const isApi = (u) => /:544\d\d\//.test(u);
function tracker(page) {
  let log = [];
  let t0 = Date.now();
  const live = new Map();
  page.on("request", (r) => {
    if (!isApi(r.url()) || r.method() === "OPTIONS") return;
    const e = { k: `${r.method()} ${r.url()} ${r.method() === "GET" ? "" : (r.postData() ?? "")}`, s: Date.now() - t0, e: null, kb: 0 };
    log.push(e);
    live.set(r, e);
  });
  const end = async (r) => {
    const e = live.get(r);
    if (!e) return;
    live.delete(r);
    e.e = Date.now() - t0;
    const s = await r.sizes().catch(() => null);
    if (s) e.kb = s.responseBodySize / 1024;
  };
  page.on("requestfinished", end);
  page.on("requestfailed", end);
  return {
    reset() { log = []; live.clear(); t0 = Date.now(); },
    async settled(quiet = 450, max = 12000) {
      const s = Date.now();
      let last = Date.now();
      while (Date.now() - s < max) {
        if (live.size) last = Date.now();
        else if (Date.now() - last >= quiet) return;
        await new Promise((r) => setTimeout(r, 25));
      }
    },
    /** Stats of the requests that started before `until` (what the reader waited for) and of all of them. */
    stats(until) {
      const depth = [];
      log.forEach((r, i) => {
        // 5 ms: a request only counts as "after" another when it started once that one had finished.
        depth[i] = 1 + Math.max(0, ...log.slice(0, i).map((p, j) => (p.e !== null && p.e <= r.s + 5 ? depth[j] : 0)));
      });
      const n = (f) => log.map((r, i) => [r, depth[i]]).filter(([r]) => f(r));
      const before = n((r) => r.s <= until);
      return {
        waves: Math.max(0, ...before.map(([, d]) => d)),
        requests: log.length,
        duplicates: log.length - new Set(log.map((r) => r.k)).size,
        api_kb: Math.round(log.reduce((a, r) => a + r.kb, 0)),
        _log: log.map((r, i) => `w${depth[i]} +${r.s}-${r.e} ${Math.round(r.kb)}kb ${r.k.replace(/https:..localhost:\d+/, "").slice(0, 150)}`),
      };
    },
  };
}
/** Records when the content of <main> last changed (elements or text; attributes and animations do not count). */
const WATCH = () => {
  window.__main = 0;
  new MutationObserver((ms) => {
    const m = document.querySelector("main#main");
    if (m && ms.some((x) => m.contains(x.target))) window.__main = Date.now();
  }).observe(document, { childList: true, subtree: true, characterData: true });
};
const READY = (need) => {
  const m = document.querySelector("main#main");
  if (!m || m.textContent.trim().length < 40) return false;
  if (m.querySelector("[aria-busy=true], [class*=skeleton-pulse], .animate-pulse, [data-testid=route-pending]")) return false;
  return !need || Boolean(document.querySelector(need));
};
async function step(page, tr, act, need) {
  tr.reset();
  const t = Date.now();
  await act();
  const ok = await page.waitForFunction(READY, need, { timeout: 20000, polling: 16 }).then(() => true, () => false);
  const ready = Date.now() - t;
  await tr.settled();
  const last = (await page.evaluate(() => window.__main)) - t;
  const complete = Math.max(ready, last);
  return { first_ms: ready, complete_ms: complete, ...tr.stats(complete), ...(ok ? {} : { stuck: 1 }) };
}
const SCREENS = {
  owner: [["promotions", "main a[href^='/promotions/']"], ["queue", "main [role=tablist]"], ["claims"], ["products"], ["analytics"], ["audit"], ["rules", "main a[href^='/rules/']"], ["billing"], ["team"], ["settings"]],
  individual: [["promotions", "main a[href^='/promotions/']"], ["studio"], ["rules", "main a[href^='/rules/']"], ["billing"], ["settings"]],
};
let queue = Promise.resolve();
const alone = (f) => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
async function run(browser, persona) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true, locale: "ar-SA" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  await page.addInitScript(WATCH);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  const tr = tracker(page);
  const S = {};
  await page.goto(`${base}/login`);
  await page.getByTestId(persona === "individual" ? "demo-audience-individual" : "demo-open").click();
  const enter = page.getByTestId(`demo-enter-${persona}`);
  if (!(await enter.isVisible().catch(() => false))) await page.getByTestId("demo-advanced-toggle").click();
  await tr.settled();
  const home = persona === "individual" ? "[data-testid=personal-dashboard]" : "[data-testid=role-home]";
  // One sign-in at a time: simultaneous sign-ins to the same demo account cancel each other, and the old build then
  // fails or the new one retries, which measures the collision and not the page.
  S["demo login → dashboard data"] = await alone(() => step(page, tr, () => enter.click(), home));
  if (args.includes("--login")) return ctx.close().then(() => ({ S, errors }));
  if (HUMAN) await page.waitForTimeout(2000);
  const point = async (loc) => {
    if (!HUMAN) return;
    await loc.hover();
    await page.waitForTimeout(250);
  };
  const nav = (k) => page.locator(`[data-testid=app-sidebar] [data-testid=nav-${k}]`).first();
  for (const [k, need] of SCREENS[persona]) {
    if (!(await nav(k).isVisible().catch(() => false))) continue;
    const from = page.url();
    await point(nav(k));
    S[`first visit: ${k}`] = await step(page, tr, async () => { await nav(k).click(); await page.waitForFunction((u) => location.href !== u, from, { timeout: 8000 }).catch(() => {}); }, need);
  }
  const back = async (k, need, name) => {
    const from = page.url();
    S[name] = await step(page, tr, async () => { await nav(k).click(); await page.waitForFunction((u) => location.href !== u, from, { timeout: 8000 }).catch(() => {}); }, need);
  };
  await back("dashboard", home, "revisit: dashboard");
  await back("promotions", "main a[href^='/promotions/']", "revisit: promotions");
  // An analysed advertisement: title first, then its report.
  const ad = page.locator("main a[href^='/promotions/']").first();
  const href = await ad.getAttribute("href").catch(() => null);
  if (href) {
    const from = page.url();
    await point(ad);
    S["open an advertisement (report)"] = await step(page, tr, async () => { await ad.click(); await page.waitForFunction((u) => location.href !== u, from); }, "main h1");
    S["reload: advertisement"] = await step(page, tr, () => page.reload({ waitUntil: "commit" }), "main h1");
  }
  S["reload: dashboard"] = await step(page, tr, () => page.goto(`${base}/dashboard`, { waitUntil: "commit" }), home);
  await ctx.close();
  return { S, errors };
}
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };
const browser = await chromium.launch();
const result = { at: new Date().toISOString(), base, runs: RUNS, personas: {} };
const all = Object.fromEntries(only.map((p) => [p, []]));
// Four contexts at a time (the work is latency-bound, not CPU-bound); the same for every build that is compared.
const jobs = Array.from({ length: RUNS }, () => only).flat();
await Promise.all(Array.from({ length: 4 }, async () => { for (let p; (p = jobs.shift()); ) all[p].push(await run(browser, p).catch((e) => ({ S: {}, errors: [`RUN FAILED ${String(e).slice(0, 300)}`] }))); }));
for (const p of only) {
  const rs = all[p];
  const steps = {};
  for (const k of [...new Set(rs.flatMap((r) => Object.keys(r.S)))]) {
    const xs = rs.map((r) => r.S[k]).filter(Boolean);
    const m = (f) => q(xs.map((x) => x[f]), 0.5);
    steps[k] = { n: xs.length, p50: m("complete_ms"), p95: q(xs.map((x) => x.complete_ms), 0.95), first: m("first_ms"), waves: m("waves"), requests: m("requests"), duplicates: m("duplicates"), api_kb: m("api_kb"), stuck: xs.filter((x) => x.stuck).length, _log: xs.at(-1)._log };
  }
  result.personas[p] = { steps, errors: [...new Set(rs.flatMap((r) => r.errors))] };
  console.log(`\n${p}`);
  console.table(Object.fromEntries(Object.entries(steps).map(([k, { _log, ...v }]) => [k, v])));
  if (result.personas[p].errors.length) console.log("errors:", result.personas[p].errors);
}
await browser.close();
writeFileSync(outFile, JSON.stringify(result, null, 1));
