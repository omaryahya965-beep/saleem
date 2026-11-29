// Reproducible performance measurement (D229, spec §21). Runs a production build (vite preview) in Chromium and
// records the same metrics for every build so before/after numbers are comparable.
//   node scripts/perf-measure.mjs <baseURL> <out.json> [runs=3]
// Point it ONLY at a preview served against the isolated stack (it logs in through the demo broker).
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const [base, out, runsArg] = process.argv.slice(2);
if (!base || !out) throw new Error("usage: perf-measure.mjs <baseURL> <out.json> [runs]");
const RUNS = Number(runsArg ?? 3);

const median = (xs) => {
  const s = xs.filter((x) => typeof x === "number").sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

/** Tracks requests so we can wait for "settled" (no request in flight for `quiet` ms) and count API calls. */
function tracker(page) {
  let inflight = 0;
  let last = Date.now();
  const log = [];
  page.on("request", (r) => {
    inflight++;
    last = Date.now();
    log.push({ url: r.url(), type: r.resourceType(), method: r.method() });
  });
  const done = () => {
    inflight = Math.max(0, inflight - 1);
    last = Date.now();
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return {
    log,
    reset: () => log.splice(0),
    /** Time of the last network activity once the page has been quiet for `quiet` ms (never before `since`). */
    async settled(quiet = 400, timeout = 20000, since = Date.now()) {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        if (inflight === 0 && Date.now() - last >= quiet) return Math.max(since, last);
        await new Promise((r) => setTimeout(r, 25));
      }
      return Date.now();
    },
  };
}

function apiStats(log) {
  const api = log.filter((r) => /:544\d\d\//.test(r.url) || /supabase\.co/.test(r.url));
  const keys = api.map((r) => `${r.method} ${r.url.replace(/[?&](apikey|access_token)=[^&]+/g, "")}`);
  const dup = keys.length - new Set(keys).size;
  return { api_requests: api.length, duplicate_api_requests: dup };
}

async function coldLoad(browser, path) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const tr = tracker(page);
  let jsBytes = 0;
  page.on("response", async (res) => {
    if (res.request().resourceType() === "script") {
      const len = Number(res.headers()["content-length"] ?? 0);
      if (len) jsBytes += len;
      else jsBytes += (await res.body().catch(() => Buffer.alloc(0))).length;
    }
  });
  await page.addInitScript(() => {
    window.__lcp = 0;
    window.__cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__lcp = e.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const t0 = Date.now();
  await page.goto(base + path, { waitUntil: "domcontentloaded" });
  const settledAt = await tr.settled();
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    return {
      ttfb_ms: nav ? Math.round(nav.responseStart) : null,
      dcl_ms: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      lcp_ms: Math.round(window.__lcp),
      cls: Number(window.__cls.toFixed(4)),
    };
  });
  const res = { ...m, settled_ms: settledAt - t0, js_kb: Math.round(jsBytes / 1024), requests: tr.log.length, ...apiStats(tr.log) };
  await ctx.close();
  return res;
}

async function demoJourney(browser, persona) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const tr = tracker(page);
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await tr.settled();
  await page.getByTestId("demo-open").click();
  if (persona === "individual") await page.getByTestId("demo-audience-individual").click();
  const btn = page.getByTestId(`demo-enter-${persona}`);
  if (!(await btn.isVisible().catch(() => false))) {
    const toggle = page.getByTestId("demo-advanced-toggle");
    if (await toggle.isVisible().catch(() => false)) await toggle.click();
  }
  tr.reset();
  const t0 = Date.now();
  await btn.click();
  await page.waitForURL(/\/(dashboard|welcome|promotions)/, { timeout: 30000 });
  const urlAt = Date.now();
  const settledAt = await tr.settled(400, 20000, urlAt);
  const login = { login_to_url_ms: urlAt - t0, login_to_usable_ms: settledAt - t0, ...apiStats(tr.log) };

  // Navigation: click each visible sidebar item once, measure click → settled.
  const nav = {};
  const items = await page
    .locator("[data-testid=app-sidebar] a")
    .evaluateAll((as) => as.map((a) => a.dataset.testid).filter(Boolean));
  for (const id of items.slice(0, 6)) {
    tr.reset();
    const c0 = Date.now();
    const before = page.url();
    await page.getByTestId(id).first().click();
    await page.waitForFunction((u) => location.href !== u, before, { timeout: 5000 }).catch(() => {});
    const u = Date.now();
    const s = await tr.settled(400, 20000, u);
    nav[id] = { url_ms: u - c0, settle_ms: s - c0, ...apiStats(tr.log) };
  }
  // Back to the dashboard (cached navigation).
  const dash = items.find((i) => /dashboard/.test(i));
  if (dash) {
    tr.reset();
    const c0 = Date.now();
    await page.getByTestId(dash).first().click();
    const s = await tr.settled(400, 20000, c0);
    nav[`${dash}#revisit`] = { settle_ms: s - c0, ...apiStats(tr.log) };
  }
  await ctx.close();
  return { login, nav };
}

const browser = await chromium.launch();
const result = { base, runs: RUNS, at: new Date().toISOString(), pages: {}, journeys: {} };
const PAGES = ["/", "/rules", "/login", "/pricing"];
const PERSONAS = ["owner", "reviewer", "individual"];
for (const p of PAGES) {
  const rs = [];
  for (let i = 0; i < RUNS; i++) rs.push(await coldLoad(browser, p).catch((e) => ({ error: String(e) })));
  const keys = Object.keys(rs.find((r) => !r.error) ?? {});
  result.pages[p] = Object.fromEntries(keys.map((k) => [k, median(rs.map((r) => r[k]))]));
}
for (const persona of PERSONAS) {
  const rs = [];
  for (let i = 0; i < RUNS; i++) rs.push(await demoJourney(browser, persona).catch((e) => ({ error: String(e).slice(0, 200) })));
  const ok = rs.filter((r) => !r.error);
  const login = ok.length
    ? Object.fromEntries(Object.keys(ok[0].login).map((k) => [k, median(ok.map((r) => r.login[k]))]))
    : { error: rs[0]?.error };
  const navKeys = ok.length ? Object.keys(ok[0].nav) : [];
  const nav = Object.fromEntries(
    navKeys.map((k) => [k, { url_ms: median(ok.map((r) => r.nav[k]?.url_ms)), settle_ms: median(ok.map((r) => r.nav[k]?.settle_ms)), api_requests: median(ok.map((r) => r.nav[k]?.api_requests)) }]),
  );
  result.journeys[persona] = { login, nav, failures: rs.length - ok.length };
}
await browser.close();
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
