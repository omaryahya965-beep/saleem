// Reproducible performance measurement (D229, spec §21; extended by PERF after D249). Runs a production build
// (vite preview) in Chromium and records the same metrics for every build so before/after numbers are comparable.
//   node scripts/perf-measure.mjs <baseURL> <out.json> [runs=3] [--throttle] [--only=pages,journeys,throttled]
// Point it ONLY at a preview served against the isolated stack (it logs in through the demo broker).
// --throttle adds a throttled pass (CDP: 150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up, 4x CPU) for the public pages
// and the owner demo login. All numbers are localhost numbers.
import { chromium } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const argv = process.argv.slice(2);
const flags = argv.filter((a) => a.startsWith("--"));
const [base, out, runsArg] = argv.filter((a) => !a.startsWith("--"));
if (!base || !out) throw new Error("usage: perf-measure.mjs <baseURL> <out.json> [runs] [--throttle] [--only=…]");
const RUNS = Number(runsArg ?? 3);
const THROTTLE = flags.includes("--throttle");
const only = flags.find((f) => f.startsWith("--only="))?.slice(7).split(",") ?? ["pages", "journeys", "throttled"];

const median = (xs) => {
  const s = xs.filter((x) => typeof x === "number").sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};
const medianObj = (rs) => {
  const ok = rs.filter((r) => r && !r.error);
  const keys = Object.keys(ok[0] ?? {}).filter((k) => typeof ok[0][k] === "number");
  return { ...Object.fromEntries(keys.map((k) => [k, median(ok.map((r) => r[k]))])), failures: rs.length - ok.length, ...(ok.length ? {} : { error: rs[0]?.error }) };
};

const THROTTLE_PROFILE = { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };
async function newPage(browser, throttled) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  if (throttled) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, ...THROTTLE_PROFILE });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  return { ctx, page };
}

const isApi = (url) => /:544\d\d\//.test(url) || /supabase\.co/.test(url);

/** Tracks requests so we can wait for "settled" (no request in flight for `quiet` ms) and count API calls. */
function tracker(page) {
  let inflight = 0;
  let last = Date.now();
  const log = [];
  let t0 = Date.now();
  page.on("request", (r) => {
    inflight++;
    last = Date.now();
    log.push({ url: r.url(), type: r.resourceType(), method: r.method(), body: r.method() === "GET" ? "" : (r.postData() ?? ""), at: Date.now() - t0 });
  });
  const done = () => {
    inflight = Math.max(0, inflight - 1);
    last = Date.now();
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return {
    log,
    reset: () => {
      log.splice(0);
      t0 = Date.now();
    },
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

/** API requests and duplicates. A duplicate = same method + URL (+ body for POST/RPC) seen twice in one step. */
function apiStats(log) {
  const api = log.filter((r) => isApi(r.url) && r.method !== "OPTIONS");
  const keys = api.map((r) => `${r.method} ${r.url.replace(/[?&](apikey|access_token)=[^&]+/g, "")} ${r.body}`);
  const dup = keys.length - new Set(keys).size;
  return { api_requests: api.length, duplicate_api_requests: dup };
}
/** Short endpoint list for diagnosis (path + first query param names), first run only. */
const apiPaths = (log) =>
  log
    .filter((r) => isApi(r.url) && r.method !== "OPTIONS")
    .map((r) => {
      const u = new URL(r.url);
      const sel = u.searchParams.get("select");
      const filters = [...u.searchParams.keys()].filter((k) => !["select", "apikey", "order", "limit", "offset"].includes(k));
      return `+${r.at} ${r.method} ${u.pathname.replace(/^\/(rest|functions|auth|storage)\/v1/, "$1")}${filters.length ? `?${filters.join(",")}` : ""}${sel && sel.length < 60 ? ` [${sel}]` : ""}`;
    });

const OBSERVERS = () => {
  window.__lcp = 0;
  window.__cls = 0;
  window.__shifts = [];
  window.__mounted = null;
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) window.__lcp = e.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => {
    for (const e of l.getEntries())
      if (!e.hadRecentInput) {
        window.__cls += e.value;
        const src = (e.sources ?? []).map((s) => {
          const n = s.node;
          if (!n || !n.tagName) return "?";
          const tid = n.getAttribute?.("data-testid");
          return `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ""}${tid ? `[${tid}]` : ""}.${String(n.className?.baseVal ?? n.className ?? "").split(" ").slice(0, 3).join(".")}`;
        });
        window.__shifts.push({ t: Math.round(e.startTime), v: Number(e.value.toFixed(4)), src });
      }
  }).observe({ type: "layout-shift", buffered: true });
  // When the SPA mounts (first child in #root): the page is interactive from here on.
  const mark = () => {
    const r = document.getElementById("root");
    if (r && r.childElementCount && window.__mounted == null) window.__mounted = performance.now();
  };
  new MutationObserver(mark).observe(document, { childList: true, subtree: true });
};

async function coldLoad(browser, path, { throttled = false, extra } = {}) {
  const { ctx, page } = await newPage(browser, throttled);
  const tr = tracker(page);
  const scripts = [];
  page.on("response", async (res) => {
    if (res.request().resourceType() === "script") {
      const body = await res.body().catch(() => Buffer.alloc(0));
      scripts.push({ file: res.url().split("/").pop(), raw: body.length, gzip: gzipSync(body).length });
    }
  });
  await page.addInitScript(OBSERVERS);
  const t0 = Date.now();
  await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 60000 });
  let extraMs = {};
  if (extra) extraMs = await extra(page, t0);
  // The SPA must have mounted (a settled network alone is not enough on a throttled CPU).
  await page.waitForFunction(() => window.__mounted != null, null, { timeout: throttled ? 60000 : 20000 }).catch(() => {});
  const settledAt = await tr.settled(throttled ? 800 : 400, throttled ? 60000 : 20000);
  await page.waitForTimeout(300); // let late layout shifts land
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      ttfb_ms: nav ? Math.round(nav.responseStart) : null,
      fcp_ms: fcp ? Math.round(fcp.startTime) : null,
      dcl_ms: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      lcp_ms: Math.round(window.__lcp),
      app_mounted_ms: window.__mounted == null ? null : Math.round(window.__mounted),
      cls: Number(window.__cls.toFixed(4)),
      shifts: window.__shifts.sort((a, b) => b.v - a.v).slice(0, 5),
      // i18n keys looked up before the app part of the dictionary arrived (PERF split; should stay 0 on public pages)
      i18n_early: [...new Set(window.__saleemI18nEarly ?? [])],
      // when each script finished loading (to split critical JS, before the app mounted, from deferred JS)
      res: performance
        .getEntriesByType("resource")
        .filter((e) => /[.]js([?]|$)/.test(e.name))
        .map((e) => [e.name.split("/").pop().split("?")[0], Math.round(e.responseEnd)]),
    };
  });
  const { shifts, i18n_early, res: loaded, ...metrics } = m;
  const early = new Set(loaded.filter(([, t]) => metrics.app_mounted_ms != null && t <= metrics.app_mounted_ms).map(([x]) => x));
  const crit = scripts.filter((x) => early.has(x.file));
  metrics.js_files_before_mount = crit.length;
  metrics.js_gzip_kb_before_mount = Math.round(crit.reduce((a, x) => a + x.gzip, 0) / 1024);
  metrics.js_raw_kb_before_mount = Math.round(crit.reduce((a, x) => a + x.raw, 0) / 1024);
  metrics.i18n_early_keys = i18n_early.length;
  const res = {
    ...metrics,
    ...extraMs,
    settled_ms: settledAt - t0,
    js_files: scripts.length,
    js_raw_kb: Math.round(scripts.reduce((a, s) => a + s.raw, 0) / 1024),
    js_gzip_kb: Math.round(scripts.reduce((a, s) => a + s.gzip, 0) / 1024),
    requests: tr.log.length,
    ...apiStats(tr.log),
    _diag: { shifts, i18n_early, scripts: scripts.map((s) => `${s.file} ${Math.round(s.raw / 1024)}K/${Math.round(s.gzip / 1024)}Kgz`), api: apiPaths(tr.log) },
  };
  await ctx.close();
  return res;
}

/** /login: when the one-click demo becomes clickable (the picker is lazy). */
const loginExtra = async (page, t0) => {
  await page.getByTestId("demo-open").waitFor({ state: "visible", timeout: 60000 }).catch(() => {});
  return { demo_ready_ms: Date.now() - t0 };
};

/** The page's main content is rendered: no route-pending skeleton, no skeleton blocks, no aria-busy region. */
const contentReady = (page, timeout = 15000) =>
  page
    .waitForFunction(() => {
      const m = document.querySelector("main#main");
      return Boolean(m) && m.textContent.trim().length > 40 && !m.querySelector("[aria-busy=true], [class*=skeleton-pulse], .animate-pulse, [data-testid=route-pending]");
    }, null, { timeout, polling: 25 })
    .then(() => true)
    .catch(() => false);

async function step(page, tr, name, act, { waitUrl = true, timeout = 20000 } = {}) {
  tr.reset();
  const before = page.url();
  const c0 = Date.now();
  await act();
  let u = null;
  if (waitUrl) {
    await page.waitForFunction((x) => location.href !== x, before, { timeout: 10000 }).catch(() => {});
    u = Date.now();
  }
  const ok = await contentReady(page);
  const r = Date.now();
  const s = await tr.settled(500, timeout, r);
  return { name, url_ms: u ? u - c0 : null, ready_ms: r - c0, ...(ok ? {} : { stuck: 1 }), settle_ms: s - c0, ...apiStats(tr.log), _api: apiPaths(tr.log), _url: page.url().replace(base, "") };
}

async function demoLogin(page, tr, persona) {
  await page.goto(`${base}/login`, { waitUntil: "domcontentloaded" });
  await tr.settled();
  if (persona === "individual") await page.getByTestId("demo-audience-individual").click();
  else await page.getByTestId("demo-open").click();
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
  // "Home visible": the dashboard's main content rendered (not a skeleton / spinner).
  const ok = await contentReady(page);
  const homeAt = Date.now();
  const settledAt = await tr.settled(500, 20000, homeAt);
  return { login_to_url_ms: urlAt - t0, login_to_home_ms: homeAt - t0, ...(ok ? {} : { stuck: 1 }), login_to_usable_ms: settledAt - t0, ...apiStats(tr.log), _api: apiPaths(tr.log) };
}

const NAV = {
  owner: ["promotions", "new", "queue", "rules", "billing", "settings"],
  individual: ["promotions", "new", "studio", "rules", "billing", "settings"],
};
const SWITCH_TO = { owner: "individual", individual: "owner" };

async function clickNav(page, key) {
  const loc = page.locator(`[data-testid=app-sidebar] [data-testid=nav-${key}]`).first();
  if (!(await loc.isVisible().catch(() => false))) return false;
  await loc.click();
  return true;
}

async function journey(browser, persona, { throttled = false, short = false } = {}) {
  const { ctx, page } = await newPage(browser, throttled);
  const tr = tracker(page);
  const login = await demoLogin(page, tr, persona);
  const steps = {};
  const keys = short ? NAV[persona].slice(0, 3) : NAV[persona];
  for (const key of keys) {
    if (!(await page.locator(`[data-testid=app-sidebar] [data-testid=nav-${key}]`).first().isVisible().catch(() => false))) {
      steps[`nav-${key}`] = { missing: true };
      continue;
    }
    steps[`nav-${key}`] = await step(page, tr, key, () => clickNav(page, key));
  }
  if (!short) {
    // Rulebook → a specific rule.
    await clickNav(page, "rules");
    await tr.settled();
    const rule = page.locator('main a[href^="/rules/"]').first();
    if (await rule.isVisible({ timeout: 5000 }).catch(() => false))
      steps["rule-open"] = await step(page, tr, "rule-open", () => rule.click());
    else steps["rule-open"] = { missing: true };
    // Ads list → a report.
    await clickNav(page, "promotions");
    await tr.settled();
    // The first advertisement / check opened from the list (its report).
    const href = await page
      .waitForFunction(() => [...document.querySelectorAll("main a[href]")].map((x) => x.getAttribute("href")).find((h) => /^[/](checks|promotions)[/][0-9a-f-]{36}/.test(h)) ?? null, null, { timeout: 8000 })
      .then((h) => h.jsonValue())
      .catch(() => null);
    const rep = page.locator(`main a[href="${href}"]`).first();
    if (await rep.isVisible({ timeout: 5000 }).catch(() => false))
      steps["report-open"] = await step(page, tr, "report-open", () => rep.click(), { timeout: 30000 });
    else steps["report-open"] = { missing: true };
  }
  steps["dashboard#revisit"] = await step(page, tr, "dashboard", () => clickNav(page, "dashboard"));
  if (!short) {
    // Workspace (organisation / personal) switch, when the user has more than one workspace.
    const sw = page.getByTestId("workspace-switcher").first();
    if (await sw.isVisible().catch(() => false)) {
      await sw.click();
      const menu = page.getByTestId("workspace-menu");
      await menu.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
      const other = menu.locator('[role=menuitem]:not([data-testid^="switch-demo"]):not(:has(svg.lucide-check))').first();
      if (await other.isVisible().catch(() => false)) {
        steps["workspace-switch"] = await step(page, tr, "workspace-switch", () => other.click(), { waitUrl: false });
        await sw.click();
        await menu.waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
      } else steps["workspace-switch"] = { missing: true };
      // Account (demo persona) switch.
      const target = menu.getByTestId(`switch-demo-${SWITCH_TO[persona]}`);
      if (await target.isVisible().catch(() => false)) {
        const label = await sw.getAttribute("aria-label").catch(() => null);
        tr.reset();
        const c0 = Date.now();
        await target.click();
        // Done once the shell shows the other persona's workspace and its home has content (15 s cap = stuck).
        await page
          .waitForFunction((l) => {
            const s = document.querySelector("[data-testid=workspace-switcher], [data-testid=workspace-pill]");
            return s && s.getAttribute("aria-label") !== l;
          }, label, { timeout: 15000 })
          .catch(() => {});
        const ok = await contentReady(page, 15000);
        const homeAt = Date.now();
        const s = await tr.settled(500, 20000, homeAt);
        steps["account-switch"] = { name: `to ${SWITCH_TO[persona]}`, home_ms: homeAt - c0, ...(ok ? {} : { stuck: 1 }), settle_ms: s - c0, ...apiStats(tr.log), _api: apiPaths(tr.log), _url: page.url().replace(base, "") };
      } else steps["account-switch"] = { missing: true };
    }
  }
  steps["i18n-early"] = { keys: await page.evaluate(() => [...new Set(window.__saleemI18nEarly ?? [])]).catch(() => []) };
  await ctx.close();
  return { login, steps };
}

function summariseJourneys(rs) {
  const ok = rs.filter((r) => !r.error);
  const login = medianObj(ok.map((r) => r.login));
  login._api = ok[0]?.login._api;
  login._runs = ok.map((r) => [r.login.login_to_home_ms, r.login.login_to_usable_ms, r.login.api_requests, r.login.duplicate_api_requests, r.login.stuck ? "stuck" : ""].join("/"));
  const steps = {};
  for (const k of Object.keys(ok[0]?.steps ?? {})) {
    if (k === "i18n-early") {
      steps[k] = { keys: [...new Set(ok.flatMap((r) => r.steps[k]?.keys ?? []))] };
      continue;
    }
    const xs = ok.map((r) => r.steps[k]).filter((x) => x && !x.missing);
    steps[k] = xs.length
      ? { ...medianObj(xs), _runs: xs.map((x) => [x.ready_ms ?? x.home_ms ?? null, x.settle_ms, x.api_requests, x.duplicate_api_requests, x.stuck ? "stuck" : ""].join("/")), _api: xs[0]._api, _url: xs[0]._url }
      : { missing: true };
  }
  return { login, steps, failures: rs.length - ok.length, errors: rs.filter((r) => r.error).map((r) => r.error) };
}

const browser = await chromium.launch();
const result = { base, runs: RUNS, at: new Date().toISOString(), method: "perf-measure v2 (PERF, after D249)", pages: {}, journeys: {}, throttled: {} };

// A real rule code for /rules/<code>, discovered from the public rulebook.
let ruleCode = null;
{
  const { ctx, page } = await newPage(browser, false);
  await page.goto(`${base}/rules`, { waitUntil: "domcontentloaded" });
  const href = await page.locator('a[href^="/rules/"]').first().getAttribute("href", { timeout: 20000 }).catch(() => null);
  ruleCode = href ? decodeURIComponent(href.split("/rules/")[1].split(/[?#]/)[0]) : null;
  await ctx.close();
}
result.rule_code = ruleCode;
const PAGES = ["/", "/individuals", "/pricing", "/login", "/rules", ...(ruleCode ? [`/rules/${encodeURIComponent(ruleCode)}`] : [])];

if (only.includes("pages"))
  for (const p of PAGES) {
    const rs = [];
    for (let i = 0; i < RUNS; i++) rs.push(await coldLoad(browser, p, { extra: p === "/login" ? loginExtra : undefined }).catch((e) => ({ error: String(e).slice(0, 200) })));
    result.pages[p] = { ...medianObj(rs), _diag: rs.find((r) => !r.error)?._diag };
    console.error(`page ${p}: lcp ${result.pages[p].lcp_ms} cls ${result.pages[p].cls} js ${result.pages[p].js_gzip_kb}Kgz`);
  }

if (only.includes("journeys"))
  for (const persona of ["owner", "individual"]) {
    const rs = [];
    for (let i = 0; i < RUNS; i++) rs.push(await journey(browser, persona).catch((e) => ({ error: String(e).slice(0, 300) })));
    result.journeys[persona] = summariseJourneys(rs);
    console.error(`journey ${persona}: login ${result.journeys[persona].login.login_to_home_ms} ms, ${result.journeys[persona].login.api_requests} api`);
  }

if (THROTTLE && only.includes("throttled")) {
  for (const p of ["/", "/login", "/rules", "/pricing"]) {
    const rs = [];
    for (let i = 0; i < Math.min(RUNS, 2); i++) rs.push(await coldLoad(browser, p, { throttled: true, extra: p === "/login" ? loginExtra : undefined }).catch((e) => ({ error: String(e).slice(0, 200) })));
    result.throttled[p] = { ...medianObj(rs), _diag: rs.find((r) => !r.error)?._diag };
    console.error(`throttled ${p}: lcp ${result.throttled[p].lcp_ms} mounted ${result.throttled[p].app_mounted_ms}`);
  }
  const rs = [];
  for (let i = 0; i < Math.min(RUNS, 2); i++) rs.push(await journey(browser, "owner", { throttled: true, short: true }).catch((e) => ({ error: String(e).slice(0, 300) })));
  result.throttled["journey:owner"] = summariseJourneys(rs);
}

await browser.close();
// --only=…: merge the measured sections into an existing result file (the others are kept).
if (flags.some((x) => x.startsWith("--only=")) && existsSync(out)) {
  const prev = JSON.parse(readFileSync(out, "utf8"));
  for (const k of ["pages", "journeys", "throttled"]) if (Object.keys(result[k]).length) prev[k] = result[k];
  prev.merged_at = result.at;
  writeFileSync(out, JSON.stringify(prev, null, 2));
} else writeFileSync(out, JSON.stringify(result, null, 2));
console.log(`wrote ${out}`);
