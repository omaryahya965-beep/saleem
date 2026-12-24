// Build-time prerendering of public pages (Arabic, signed-out) for fast first paint.
// Run after `vite build`:  node scripts/prerender.mjs [distDir]
// Each route gets dist/<route>/index.html with the rendered markup in <div id="prerender">.
// At runtime the SPA mounts into #root and removes #prerender before its first paint
// (see frontend/src/lib/prerender.ts); English visitors never see it (styles.css, inline script).
//
// A page is written only when it holds real content, and every written page is opened again with JavaScript off. What
// happened is never silent: the build log ends with one «PRERENDER …» line (a boxed warning when a page is missing),
// dist/prerender-status.json records it, and scripts/smoke-production.mjs reads that file on the deployed site.
// A missing snapshot does not break the site (that page shows once the app has loaded, as before prerendering), so the
// deployment goes on; set PRERENDER_STRICT=1 to fail the build instead.
import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const dist = path.resolve(process.argv[2] ?? "frontend/dist");
const ROUTES = ["/", "/individuals", "/business", "/pricing", "/sample", "/rules", "/login", "/signup", "/legal/terms", "/legal/privacy", "/legal/disclaimer", "/legal/ai", "/checks/d0000000-0000-0000-0000-000000000001", "/checks/d0000000-0000-0000-0000-000000000002", "/checks/d0000000-0000-0000-0000-000000000003", "/checks/d0000000-0000-0000-0000-000000000004"];
const STRICT = process.env.PRERENDER_STRICT === "1";
const PARALLEL = 4;
const started = Date.now();
const seconds = () => Math.round((Date.now() - started) / 1000);

// Run twice on the same folder, index.html already holds the home page's snapshot: start from the clean shell again.
let rawTemplate = fs.readFileSync(path.join(dist, "index.html"), "utf8");
if (rawTemplate.includes('id="prerender"')) rawTemplate = fs.readFileSync(path.join(dist, "spa.html"), "utf8").replace(/<!--shell-->.*<!--\/shell-->/, "");
if (!rawTemplate.includes('<div id="root"></div>') || rawTemplate.includes('id="prerender"')) {
  console.error(`prerender: ${dist} holds no clean app shell; run the build again`);
  process.exit(1);
}
// Preload the two fonts the first screen needs (Arabic UI 400, Arabic display 700) so text
// doesn't re-layout late on slow networks.
const fonts = fs
  .readdirSync(path.join(dist, "assets"))
  .filter((f) => /^(plex-arabic-400|naskh-arabic-700)-.*\.woff2$/.test(f));
const preloads = fonts.map((f) => `<link rel="preload" href="/assets/${f}" as="font" type="font/woff2" crossorigin>`).join("");
const lowPriority = rawTemplate.includes('rel="preload"') ? rawTemplate : rawTemplate.replace("</head>", `${preloads}</head>`);
// Pages without a snapshot (signed-in pages, or no browser at build time) show nothing until the app runs: its scripts
// come first there.
const template = lowPriority.replaceAll(' fetchpriority="low"', "");

/** The chunks called `names` and every chunk they import, as built. */
function withImports(names) {
  const assets = path.join(dist, "assets");
  const files = fs.readdirSync(assets).filter((f) => f.endsWith(".js"));
  const found = new Set();
  const add = (file) => {
    if (found.has(file)) return;
    found.add(file);
    for (const [, dep] of fs.readFileSync(path.join(assets, file), "utf8").matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) add(dep);
  };
  for (const name of names) {
    const file = files.find((f) => f.startsWith(`${name}-`) && f.length === name.length + 12);
    if (file) add(file);
    else console.warn(`prerender: no chunk called ${name}, so signed-in pages do not ask for it early`);
  }
  return [...found].map((f) => `/assets/${f}`);
}
// The shell of the signed-in pages: the browser asks at once for the parts every one of them needs (each used to be
// found only after the one before it had run) and opens the connection to the database.
const api = process.env.VITE_SUPABASE_URL;
const shell = template.replace(
  "</head>",
  () =>
    "<!--shell-->" +
    (api ? `<link rel="preconnect" href="${new URL(api).origin}" crossorigin>` : "") +
    withImports(["supabase", "ar-app", "AppFrame", "warm"])
      .filter((f) => !template.includes(f))
      .map((f) => `<link rel="modulepreload" crossorigin href="${f}">`)
      .join("") +
    "<!--/shell--></head>",
);
const fileOf = (route) => (route === "/" ? path.join(dist, "index.html") : path.join(dist, route.slice(1), "index.html"));
// Start clean: a page that fails now must not keep the snapshot of an earlier run.
fs.writeFileSync(path.join(dist, "spa.html"), shell);
fs.writeFileSync(path.join(dist, "index.html"), template);
for (const route of ROUTES.slice(1)) fs.rmSync(fileOf(route), { force: true });
fs.rmSync(path.join(dist, "prerender-status.json"), { force: true });
// Whatever goes wrong below ends in the same report, never in a half-written result that looks complete.
process.on("uncaughtException", (e) => {
  for (const route of ROUTES) fs.rmSync(fileOf(route), { force: true });
  fs.writeFileSync(fileOf("/"), template);
  finish(`stopped unexpectedly (${first(e)})`);
});

const failed = []; // { route, reason }
let chromiumFrom = "already there";
let server;
const first = (e) => String(e?.message ?? e).split("\n")[0];
function finish(reason) {
  server?.close();
  const missing = reason ? ROUTES.map((route) => ({ route, reason })) : failed;
  const done = ROUTES.length - missing.length;
  const state = !missing.length ? "complete" : done ? "partial" : "failed";
  fs.writeFileSync(
    path.join(dist, "prerender-status.json"),
    JSON.stringify({ commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null, state, pages: done, expected: ROUTES.length, missing, chromium: reason ? "none" : chromiumFrom, seconds: seconds() }, null, 1),
  );
  if (state === "complete") {
    console.log(`PRERENDER COMPLETE: ${done}/${ROUTES.length} pages, each checked with JavaScript off (${seconds()} s, Chromium ${chromiumFrom})`);
    process.exit(0);
  }
  const lines = [
    `PRERENDER ${state.toUpperCase()}: only ${done} of ${ROUTES.length} public pages have their content in the HTML.`,
    ...(reason ? [`Reason: ${reason}`] : missing.map((m) => `${m.route}: ${m.reason}`)),
    "Visitors of these pages see nothing until the app has loaded (slower first screen; everything still works).",
    STRICT ? "PRERENDER_STRICT=1: the build stops here." : "The deployment goes on. Set PRERENDER_STRICT=1 to stop it instead.",
  ];
  const bar = "!".repeat(110);
  console.error(`\n${bar}\n${lines.map((l) => `!! ${l}`).join("\n")}\n${bar}\n`);
  process.exit(STRICT ? 1 : 0);
}

/**
 * Vercel's build image (Amazon Linux 2023) has no browser. There, get Playwright's headless Chromium and the system
 * libraries it needs, for this build only: with dnf when the build runs as root (or may use sudo without a password),
 * otherwise by unpacking the missing libraries into a temporary folder, which needs no rights. Anywhere else
 * (developers, CI) nothing is installed.
 */
const CHROMIUM_LIBS = "nss nspr atk at-spi2-atk at-spi2-core cups-libs dbus-libs libdrm libxkbcommon libX11 libXcomposite libXdamage libXext libXfixes libXrandr libxcb mesa-libgbm pango cairo alsa-lib".split(" ");
let launchEnv;
const run = (cmd, args, options = {}) => spawnSync(cmd, args, { stdio: ["ignore", "ignore", "inherit"], timeout: 180_000, ...options }).status === 0;
const read = (cmd, args, env) => spawnSync(cmd, args, { encoding: "utf8", timeout: 120_000, env: { ...process.env, ...env } }).stdout ?? "";

async function installChromium() {
  if (process.platform !== "linux" || !fs.existsSync("/usr/bin/dnf")) return false;
  const twice = (f) => f() || f();
  const browserReady = () => twice(() => run("npx", ["playwright", "install", "--only-shell", "chromium"]));
  const install = ["install", "-y", "-q", ...CHROMIUM_LIBS];
  if (process.getuid() === 0 && twice(() => run("dnf", install))) chromiumFrom = "installed";
  else if (run("sudo", ["-n", "true"], { stdio: "ignore" }) && run("sudo", ["-n", "dnf", ...install])) chromiumFrom = "installed with sudo";
  else {
    if (!browserReady() || !(await unpackLibraries())) return false;
    chromiumFrom = "installed without root rights";
  }
  if (!browserReady()) return false;
  chromiumFrom += ` in ${seconds()} s`;
  return true;
}

/** Asks the browser which libraries are missing, unpacks the packages that hold them, and asks again until none is. */
async function unpackLibraries() {
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), ".cache/ms-playwright");
  const file = fs.readdirSync(cache, { recursive: true }).find((f) => /chrome-headless-shell$/.test(f) && fs.statSync(path.join(cache, f)).isFile());
  if (!file) return false;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chromium-libs-"));
  const env = { LD_LIBRARY_PATH: [path.join(dir, "usr/lib64"), process.env.LD_LIBRARY_PATH].filter(Boolean).join(":") };
  const missing = () => [...new Set([...read("ldd", [path.join(cache, file)], env).matchAll(/^\s*(\S+) => not found/gm)].map((m) => m[1]))];
  // Not listed as missing: two parts nss opens by itself, and one system font (without any, Chromium stops at start).
  let wanted = ["nss-softokn", "nss-softokn-freebl", "dejavu-sans-fonts", ...missing().map((so) => `${so}()(64bit)`)];
  for (let round = 0; round < 6 && wanted.length; round++) {
    const query = ["repoquery", "-q", "--location", "--latest-limit=1", `--arch=${process.arch === "arm64" ? "aarch64" : "x86_64"},noarch`, ...wanted.flatMap((w) => ["--whatprovides", w])];
    const urls = [...new Set(read("dnf", query).split("\n").filter((l) => l.startsWith("https://")))];
    if (!urls.length) return false;
    await Promise.all(
      urls.map(async (url) => {
        const rpm = path.join(dir, path.basename(new URL(url).pathname));
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        fs.writeFileSync(rpm, Buffer.from(await res.arrayBuffer()));
        if (!run("rpm2archive", [rpm]) || !run("tar", ["-xzf", `${rpm}.tgz`, "-C", dir])) throw new Error(`cannot unpack ${rpm}`);
      }),
    );
    wanted = missing().map((so) => `${so}()(64bit)`);
  }
  const fontsConf = path.join(dir, "fonts.conf");
  fs.writeFileSync(fontsConf, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}/usr/share/fonts</dir><cachedir>${dir}/fontcache</cachedir></fontconfig>`);
  launchEnv = { ...process.env, ...env, ...(fs.existsSync("/etc/fonts/fonts.conf") ? {} : { FONTCONFIG_FILE: fontsConf }) };
  return !wanted.length;
}

const types = { ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain", ".json": "application/json" };
let snapshots = false; // false: the clean shell for every route (rendering); true: the written pages (checking)
server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = path.join(dist, url);
  if (url !== "/" && fs.existsSync(file) && fs.statSync(file).isFile()) {
    res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" });
    return fs.createReadStream(file).pipe(res);
  }
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end(snapshots && fs.existsSync(fileOf(url)) ? fs.readFileSync(fileOf(url)) : template);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const launch = () => chromium.launch(launchEnv ? { env: launchEnv } : {});
let browser;
try {
  browser = await launch().catch(async (e) => {
    if (await installChromium()) return launch();
    throw e;
  });
} catch (e) {
  finish(`no browser at build time (${first(e)})`);
}

const app = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await app.addInitScript(() => {
  localStorage.setItem("saleem-lang", "ar");
  // Idle-time downloads (lib/prerender.ts afterFirstScreen) wait, so they are never counted as needed for the page.
  window.requestIdleCallback = (start) => window.setTimeout(start, 1500);
  window.cancelIdleCallback = (h) => window.clearTimeout(h);
  // What moves by itself every few seconds (the home page's example) is kept in its first state, the one the app shows.
  const later = window.setTimeout.bind(window);
  window.setTimeout = (f, ms, ...args) => (ms >= 4000 ? 0 : later(f, ms, ...args));
});

// Small public answers a page shows right away: kept in its HTML, so the app starts with them instead of emptying the
// cards the visitor is already reading (lib/prerender.ts builtData). It still asks the server for the current ones.
const KEPT = ["plan_catalog", "authority_coverage"];
const pageText = () => ({
  heading: document.querySelector("#prerender h1, #root h1")?.textContent?.trim() ?? "",
  text: document.querySelector("main#main")?.innerText?.trim().length ?? 0,
  loading: document.querySelectorAll('main#main [aria-busy="true"]').length,
  error: document.querySelector('main#main [role="alert"]')?.textContent?.trim().slice(0, 80) ?? "",
});
const problem = (p) =>
  p.error ? `shows an error («${p.error}»)` : p.loading ? "still loading" : !p.heading ? "no heading" : p.text < 200 ? `almost empty (${p.text} characters)` : "";

async function render(route) {
  const page = await app.newPage();
  const scripts = new Set();
  const kept = {};
  const reading = [];
  let otherData = false;
  page.on("request", (r) => r.resourceType() === "script" && scripts.add(new URL(r.url()).pathname));
  page.on("response", (r) => {
    const rpc = /\/rest\/v1\/(?:rpc\/)?(\w+)/.exec(r.url())?.[1];
    if (!rpc || r.request().method() === "OPTIONS") return;
    if (KEPT.includes(rpc) && r.ok()) reading.push(r.json().then((rows) => (kept[rpc] = rows), () => {}));
    else otherData = true;
  });
  try {
    await page.goto(`${base}${route}`, { waitUntil: "load", timeout: 30_000 });
    await page.waitForSelector("main#main > *", { timeout: 20_000 });
    // The chunks this page needed to render, so a visitor's browser fetches them together, behind the page itself.
    const needed = [...scripts];
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {}); // media may stream indefinitely
    await page.waitForFunction(() => !document.querySelector('main#main [aria-busy="true"]'), null, { timeout: 10_000 }).catch(() => {});
    const bad = problem(await page.evaluate(pageText));
    if (bad) throw new Error(bad);
    await Promise.all(reading);
    const html = await page.evaluate(() => {
      const root = document.getElementById("root").cloneNode(true);
      // Strip interactive-only bits that must not appear before hydration (portals, live regions).
      root.querySelectorAll("[data-sonner-toaster], [data-radix-popper-content-wrapper]").forEach((n) => n.remove());
      // Links work before the app has loaded; what needs the app (buttons, fields) waits for it.
      root.querySelectorAll("button, input, select, textarea, [role=button], [role=tab], [contenteditable]").forEach((n) => n.setAttribute("inert", ""));
      return root.innerHTML;
    });
    // The database client is no longer needed for the first screen when all its data is in the page.
    const chunks = needed
      .filter((f) => f.startsWith("/assets/") && !lowPriority.includes(f) && (otherData || !/\/(vendor-)?supabase-/.test(f)))
      .map((f) => `<link rel="modulepreload" fetchpriority="low" crossorigin href="${f}">`)
      .join("");
    const data = Object.keys(kept).length
      ? `<script type="application/json" id="prerender-data">${JSON.stringify(kept).replaceAll("<", "\\u003c")}</script>`
      : "";
    const out = lowPriority
      .replace("</head>", () => `${chunks}</head>`)
      .replace('<div id="root"></div>', () => `<div id="prerender">${html}</div>${data}<div id="root"></div>`);
    return { out, kb: Math.round(out.length / 1024) };
  } finally {
    await page.close();
  }
}

/** Runs `work` on every route, a few at a time; a route that fails twice is recorded and keeps the plain shell. */
async function each(routes, work) {
  const queue = [...routes];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let route = queue.shift(); route; route = queue.shift())
        await work(route)
          .catch(() => work(route))
          .catch((e) => {
            failed.push({ route, reason: first(e) });
            fs.rmSync(fileOf(route), { force: true });
            if (route === "/") fs.writeFileSync(fileOf("/"), template);
          });
    }),
  );
}

await each(ROUTES, async (route) => {
  const { out, kb } = await render(route);
  fs.mkdirSync(path.dirname(fileOf(route)), { recursive: true });
  fs.writeFileSync(fileOf(route), out);
  console.log(`prerendered ${route} (${kb} KB)`);
});

// What a visitor gets before any script runs: every written page again, with JavaScript off.
snapshots = true;
const plain = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
const headings = new Map();
await each(ROUTES.filter((r) => !failed.some((f) => f.route === r)), async (route) => {
  const page = await plain.newPage();
  try {
    await page.goto(`${base}${route}`, { waitUntil: "domcontentloaded", timeout: 20_000 });
    const seen = await page.evaluate(pageText);
    const bad = problem(seen);
    if (bad) throw new Error(`without JavaScript: ${bad}`);
    headings.set(route, seen.heading);
  } finally {
    await page.close();
  }
});
for (const [route, heading] of headings)
  if (route !== "/" && heading === headings.get("/")) {
    failed.push({ route, reason: "holds the home page's content" });
    fs.rmSync(fileOf(route), { force: true });
  }

await browser.close();
finish();
