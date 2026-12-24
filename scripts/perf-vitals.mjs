// QA-PERF: FCP, LCP, CLS and main-thread blocking time of the public pages, cold cache, for one or more builds.
//   node scripts/perf-vitals.mjs <out.json> [runs=5] <label>=<distDir> [<label>=<distDir> …]
// Serves each build like Vercel does (gzip, a prerendered <route>/index.html when present, else spa.html). Profiles:
//   mobile  = 150 ms RTT, 1.6 Mbit/s, 4x slower CPU, 390 px (Lighthouse's slow-4G numbers)
//   desktop = 40 ms RTT, 10 Mbit/s, no CPU slowdown, 1440 px
// Runs one page at a time: parallel pages would share the CPU and distort the numbers.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { gzipSync } from "node:zlib";

const [out, ...rest] = process.argv.slice(2);
const runs = /^\d+$/.test(rest[0] ?? "") ? Number(rest.shift()) : 5;
const builds = rest.map((a) => [a.slice(0, a.indexOf("=")), path.resolve(a.slice(a.indexOf("=") + 1))]);
if (!out || !builds.length) throw new Error("usage: perf-vitals.mjs <out.json> [runs] <label>=<distDir> …");
const PAGES = ["/", "/pricing", "/login"];
const PROFILES = {
  mobile: { rtt: 150, mbit: 1.6, cpu: 4, viewport: { width: 390, height: 844 } },
  desktop: { rtt: 40, mbit: 10, cpu: 1, viewport: { width: 1440, height: 900 } },
};
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };

function serve(dist) {
  const cache = new Map();
  const send = (res, file) => {
    if (!cache.has(file)) cache.set(file, gzipSync(fs.readFileSync(file)));
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Content-Encoding": "gzip" });
    res.end(cache.get(file));
  };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
    const file = path.join(dist, url);
    if (path.extname(url)) return fs.existsSync(file) ? send(res, file) : res.writeHead(404).end();
    const page = path.join(file, "index.html");
    send(res, fs.existsSync(page) ? page : path.join(dist, fs.existsSync(path.join(dist, "spa.html")) ? "spa.html" : "index.html"));
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const browser = await chromium.launch();
const rows = [];
const samples = [];
for (const [label, dist] of builds) {
  const server = await serve(dist);
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [profile, p] of Object.entries(PROFILES))
    for (const route of PAGES) {
      const got = [];
      for (let i = 0; i < runs; i++) {
        const context = await browser.newContext({ viewport: p.viewport, locale: "ar-SA" });
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: p.rtt, downloadThroughput: (p.mbit * 1e6) / 8, uploadThroughput: 750e3 / 8 });
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
        await page.addInitScript(() => {
          const v = (window.__v = { fcp: 0, lcp: 0, cls: 0, tbt: 0, ready: 0 });
          const on = (type, f) => new PerformanceObserver((l) => l.getEntries().forEach(f)).observe({ type, buffered: true });
          on("paint", (e) => e.name === "first-contentful-paint" && (v.fcp = e.startTime));
          on("largest-contentful-paint", (e) => (v.lcp = e.startTime));
          on("layout-shift", (e) => !e.hadRecentInput && (v.cls += e.value));
          on("longtask", (e) => (v.tbt += Math.max(0, e.duration - 50)));
          new MutationObserver((_m, o) => {
            // The live app's own content (not the inert snapshot): from here buttons and links react.
            if (!document.querySelector("#root main#main > *")) return;
            v.ready = performance.now();
            o.disconnect();
          }).observe(document, { childList: true, subtree: true });
        });
        await page.goto(base + route, { waitUntil: "networkidle", timeout: 60_000 });
        await page.waitForFunction(() => window.__v.ready > 0, null, { timeout: 30_000 });
        got.push(await page.evaluate(() => window.__v));
        await context.close();
      }
      const m = (k, d = 0) => Number(median(got.map((g) => g[k])).toFixed(d));
      samples.push({ label, profile, route, got });
      rows.push({ build: label, profile, page: route, n: got.length, FCP: m("fcp"), LCP: m("lcp"), CLS: m("cls", 3), TBT: m("tbt"), interactive: m("ready") });
    }
  server.close();
}
await browser.close();
fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), runs, profiles: PROFILES, rows, samples }, null, 1));
console.table(rows);
