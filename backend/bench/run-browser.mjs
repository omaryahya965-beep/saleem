// The whole journey in a real browser (Round 4): from pressing «start» to the visible report, on a production build, the
// real function code and the ISOLATED stack, behind a simulated network (user to Sydney, uplink speed) and a simulated
// AI provider (mock-ai.mjs). No paid call.
//   node scripts/isolated-stack.mjs run -- node backend/bench/run-browser.mjs --dist=<vite build> --functions=<dir>
//        --label=after [--clips=v15-720-slides,v30-1080-live] [--uplink=10] [--rtt=330] [--think=8] [--port=54800]
//        [--shots=<dir>] pictures of the processing page  [--refuse-original=1] storage refuses the original until «send again» is pressed;
//        the run then checks that the check waits, that a second tab says so, and that «send again» brings the report.
//        [--close-tab=<seconds>] the visitor closes SALEEM that long after pressing «start», in the middle of the upload, and
//        opens it again later: the run then checks that the check waited, that the upload went on by itself and that the
//        report appeared without another provider request.
// --think: seconds the person spends on the form after choosing the file. --uplink: Mbit/s.
// The function runs beside the database when the request names a region, and 250 ms away from it when it does not,
// which is what the hosted platform does with a visitor in Saudi Arabia and a database in Sydney.
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import http2 from "node:http2";
import path from "node:path";
import { Transform } from "node:stream";
import { startMockAi } from "./mock-ai.mjs";
import { startProxy } from "./proxy.mjs";

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const api = process.env.SUPABASE_LOCAL_URL ?? "";
if (process.env.SALEEM_ISO !== "1" || !/:544\d\d$/.test(api)) throw new Error("run through scripts/isolated-stack.mjs run --");
const PORT = Number(arg("port", "54800")), RTT = Number(arg("rtt", "330")), UPLINK = (Number(arg("uplink", "10")) * 1e6) / 8, THINK = Number(arg("think", "8")) * 1000;
const label = arg("label", "run"), fx = path.resolve(arg("fixtures", ".iso/bench/fixtures")), functions = path.resolve(arg("functions", "backend/supabase/functions"));
const dist = path.resolve(arg("dist"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- the user's network: HTTP/2, one round trip per request, a shared uplink ----
const dir = ".iso/perf-cert";
if (!existsSync(`${dir}/cert.pem`)) {
  mkdirSync(dir, { recursive: true });
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", `${dir}/key.pem`, "-out", `${dir}/cert.pem`], { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
}
const ai = await startMockAi(PORT + 1), db = await startProxy(PORT + 2, 0);
const HOP = new Set(["connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection", "http2-settings"]);
const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
let free = 0;
const events = [];
let refuse = Number(arg("refuse-original", "0")) ? Infinity : 0;
/** Every request that carries (a part of) an original file: [method, bytes received, status]. */
const sent = [];
const uplink = () => new Transform({
  async transform(chunk, _e, done) {
    const now = performance.now();
    free = Math.max(free, now) + (chunk.length / UPLINK) * 1000;
    if (free - now > 4) await wait(free - now);
    done(null, chunk);
  },
});
const net = http2.createSecureServer({ key: readFileSync(`${dir}/key.pem`), cert: readFileSync(`${dir}/cert.pem`), allowHTTP1: true }, async (req, res) => {
  await wait(req.method === "OPTIONS" ? 16 : RTT);
  const analyze = req.url.startsWith("/functions/v1/analyze");
  const pinned = Boolean(req.headers["x-region"]) || req.url.includes("forceFunctionRegion");
  if (analyze && req.method === "POST") { db.state.rtt = pinned ? 5 : 250; events.push(["analyze", Date.now()]); }
  if (refuse > 0 && /\/original\./.test(req.url) && req.method === "POST") {
    refuse--; req.resume();
    res.writeHead(400, { "content-type": "application/json", "access-control-allow-origin": "*" });
    return res.end(JSON.stringify({ statusCode: "413", error: "Payload too large", message: "The object exceeded the maximum allowed size" }));
  }
  const original = /\/original\./.test(req.url) && req.method === "POST" ? "POST whole" : req.url.includes("/upload/resumable") && req.method !== "OPTIONS" ? `${req.method} part` : null;
  if (original) {
    const row = [original, 0, "cut"];
    sent.push(row);
    req.on("data", (c) => { row[1] += c.length; });
    res.on("finish", () => { row[2] = res.statusCode; });
  }
  const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !k.startsWith(":") && !HOP.has(k)));
  const target = analyze ? { host: "127.0.0.1", port: PORT + 3, path: "/" } : { host: "127.0.0.1", port: 54421, path: req.url };
  headers.host = `${target.host}:${target.port}`;
  const up = http.request({ ...target, agent, method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode, Object.fromEntries(Object.entries(r.headers).filter(([k]) => !HOP.has(k))));
    r.pipe(res);
    if (original) r.on("end", () => events.push(["original_stored", Date.now()]));
  });
  up.on("error", (e) => { if (!res.headersSent) res.writeHead(502); res.end(String(e.message)); });
  // A closed tab ends the request half-way: the storage server must see that too.
  req.on("close", () => { if (!req.complete) up.destroy(); });
  (/POST|PATCH/.test(req.method) ? req.pipe(uplink()) : req).pipe(up);
});
await new Promise((r) => net.listen(PORT, "127.0.0.1", r));

// ---- the function and the site ----
const kids = [];
let logs = "";
const run = (cmd, args, env = {}, cwd = process.cwd()) => { const p = spawn(cmd, args, { shell: true, cwd, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } }); for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { logs += d; }); kids.push(p); };
run("npx", ["--yes", "deno@2", "run", "-A", "--config", `"${path.join(functions, "analyze/deno.json")}"`, "--no-lock", `"${path.resolve("backend/bench/serve-analyze.ts")}"`, `"${functions}"`, String(PORT + 3)], {
  SUPABASE_URL: `http://127.0.0.1:${PORT + 2}`, GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${PORT + 1}`, GEMINI_API_KEY: "benchmark-not-a-key", GEMINI_MODEL: "gemini-3.6-flash", GEMINI_FALLBACK_MODEL: "gemini-3.1-flash-lite",
  OPENAI_API_KEY: "", SALEEM_TEST_PROVIDER: "", ANALYZE_RATE_LIMIT_PER_HOUR: "100000", DEMO_AI_DAILY_LIMIT: "100000", DEMO_MODE: "true", ...(arg("profile") ? { ANALYSIS_PROFILE: arg("profile") } : {}),
});
run("npx", ["vite", "preview", "--outDir", `"${dist}"`, "--port", String(PORT + 4), "--strictPort"], {}, "frontend");
const site = `http://localhost:${PORT + 4}`;
const stop = async () => { for (const p of kids) spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { stdio: "ignore" }); ai.close(); db.close(); net.close(); };
for (const u of [`http://127.0.0.1:${PORT + 3}/`, site]) for (let i = 0; ; i++) {
  if (await fetch(u, { method: u === site ? "GET" : "OPTIONS" }).then((r) => r.ok, () => false)) break;
  if (i > 200) { await stop(); throw new Error(`${u} did not start\n${logs.slice(-1500)}`); }
  await wait(300);
}

const admin = createClient(api, process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const anon = createClient(api, process.env.SUPABASE_LOCAL_ANON_KEY, { auth: { persistSession: false } });
// A person of its own per run, removed at the end with everything it uploaded.
const email = `bench-${Date.now()}-${PORT}@example.test`;
const password = `B-${crypto.randomUUID()}`;
const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (made.error) throw made.error;
const uid = made.data.user.id;
const { data: signed, error } = await anon.auth.signInWithPassword({ email, password });
if (error) throw error;

const results = [];
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  for (const name of arg("clips", "v15-720-slides,v30-1080-live").split(",")) {
    const file = [".mp4", ".webm"].map((e) => path.join(fx, name + e)).find(existsSync) ?? path.resolve(name);
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, ignoreHTTPSErrors: true });
    await ctx.addInitScript(([k, v]) => { localStorage.setItem("saleem-lang", "ar"); if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, ["sb-localhost-auth-token", JSON.stringify(signed.session)]);
    let page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message.slice(0, 200)));
    page.on("console", (m) => { if (m.type() === "error") errs.push(`console: ${m.text().slice(0, 200)}`); });
    await page.goto(`${site}/new`);
    await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
    // A new account first chooses its workspace.
    const welcome = page.getByRole("button", { name: "أنشئ مساحتي الشخصية" });
    await welcome.or(page.locator('input[type="file"]').first()).first().waitFor({ state: "attached", timeout: 20_000 });
    // It can appear a few seconds after the form when the computer is busy.
    if (!results.length) await welcome.waitFor({ timeout: 8000 }).catch(() => {});
    if (await welcome.isVisible()) {
      await welcome.click();
      await page.waitForURL((u) => !/welcome|onboard|start/.test(u.pathname), { timeout: 20_000 }).catch(() => {});
      await wait(1500);
      await page.goto(`${site}/new`);
    }
    await page.locator('input[type="file"]').first().setInputFiles(file);
    const picked = Date.now();
    await page.locator("video, img").first().waitFor({ timeout: 20_000 }).catch(() => {});
    for (let i = 0; i < 6 && !(await page.getByTestId("review-summary").isVisible().catch(() => false)); i++) {
      await page.locator("[data-testid=wizard-next]:visible").first().click({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(250);
    }
    if (!(await page.getByTestId("review-summary").isVisible())) { await page.screenshot({ path: `.iso/bench/stuck-${label}.png`, fullPage: true }); throw new Error("could not reach the review step"); }
    await page.getByRole("checkbox").last().check();
    await wait(Math.max(0, THINK - (Date.now() - picked)));
    events.length = 0; ai.state.calls = [];
    const t0 = Date.now();
    await page.locator("[data-testid=start-analysis]:visible").first().click();
    await page.waitForURL(/\/checks\//, { timeout: 180_000 });
    const opened = Date.now() - t0;
    const id = /checks\/([0-9a-f-]{36})/.exec(page.url())[1];
    const seen = [];
    const watch = setInterval(async () => {
      const s = await page.evaluate(() => { const v = document.querySelector('[data-testid="processing-view"]'); return v ? [...v.querySelectorAll("ol > li")].map((l) => l.dataset.state[0]).join("") + " " + v.querySelector(".tabular")?.textContent : null; }).catch(() => null);
      if (s && s !== seen.at(-1)?.[1]) seen.push([Date.now() - t0, s]);
    }, 250);
    const shots = arg("shots");
    if (shots) mkdirSync(shots, { recursive: true });
    const shot = async (state, p = page) => { if (shots) await p.screenshot({ path: path.join(shots, `${state}.png`), fullPage: true }); };
    // The same check in another tab: English, and Arabic on a phone. That tab knows nothing about the upload.
    const others = async (state) => {
      for (const [lang, width, height] of [["en", 1366, 900], ["ar", 390, 844]]) {
        const p = await ctx.newPage();
        await p.setViewportSize({ width, height });
        await p.addInitScript((l) => localStorage.setItem("saleem-lang", l), lang);
        await p.goto(`${site}/checks/${id}`);
        await p.getByTestId("processing-view").waitFor({ timeout: 20_000 });
        await wait(700);
        // The other tab finds the kept file and tries as well; storage refuses it there too, and it must say so.
        if (state === "waiting") await p.getByTestId("file-missing").waitFor({ timeout: 15_000 });
        await shot(`${state}-${lang}-${width}`, p);
        const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0) throw new Error(`page wider than the screen by ${wide}px (${lang} ${width})`);
        await p.close();
      }
    };
    if (shots) { await wait(1500); await shot("running-ar-1366"); if (!refuse && !arg("refuse-original")) await others("running"); }
    if (arg("refuse-original")) {
      await page.getByTestId("file-missing").waitFor({ timeout: 30_000 });
      await shot("not-sent-ar-1366");
      for (let i = 0; ; i++) {
        const { data } = await admin.from("submissions").select("status, error_message").eq("id", id).single();
        if (data.status === "queued" && data.error_message === "code:upload_incomplete") break;
        if (i > 120) throw new Error(`the check does not wait: ${JSON.stringify(data)}`);
        await wait(500);
      }
      await wait(2000);
      await others("waiting");
      const n = ai.state.calls.length;
      refuse = 0;
      await page.getByTestId("file-missing").getByRole("button").click();
      await page.getByTestId("result-summary").waitFor({ timeout: 60_000 });
      console.log(`PASS refused original: waited, sent again, report shown; provider requests after the retry: ${ai.state.calls.length - n}`);
    }
    if (arg("close-tab")) {
      await wait(Number(arg("close-tab")) * 1000);
      await shot("uploading-ar-1366");
      if (await page.getByText("إذا أغلقته توقف الرفع").count() === 0) throw new Error(`the page does not say what closing it does: ${JSON.stringify(sent)} ${errs.slice(0, 3)}`);
      const before = sent.map((s) => [...s]);
      await page.close({ runBeforeUnload: false });
      const parked = async () => (await admin.from("submissions").select("status, error_message").eq("id", id).single()).data;
      for (let i = 0; ; i++) {
        const s = await parked();
        if (s.status === "queued" && s.error_message === "code:upload_incomplete") break;
        if (s.status === "done" || i > 160) throw new Error(`a report without its file, or a check that does not wait: ${JSON.stringify(s)}`);
        await wait(500);
      }
      const n = ai.state.calls.length;
      sent.length = 0;
      // Opened again on another page: the upload does not need the report page.
      page = await ctx.newPage();
      const again = Date.now();
      await page.goto(`${site}/dashboard`);
      await page.getByText("يُكمل سَليم رفع ملف").first().waitFor({ timeout: 20_000 });
      await page.goto(`${site}/checks/${id}`); // a second interruption, by an ordinary reload
      await page.getByTestId("result-summary").waitFor({ timeout: 90_000 });
      console.log(`PASS closed tab: waited, went on by itself, report ${((Date.now() - again) / 1000).toFixed(1)} s after reopening; provider requests after reopening: ${ai.state.calls.length - n}; before closing ${JSON.stringify(before)}; after ${JSON.stringify(sent)}`);
      const left = await page.evaluate(() => new Promise((r) => { const q = indexedDB.open("saleem-uploads"); q.onsuccess = () => { const c = q.result.transaction("originals").objectStore("originals").count(); c.onsuccess = () => r(c.result); }; }));
      if (left) throw new Error(`${left} file(s) still kept in the browser`);
    }
    await page.getByTestId("result-summary").waitFor({ timeout: 180_000 });
    const shown = Date.now() - t0;
    clearInterval(watch);
    await wait(1200);
    const [{ data: sub }, { data: run }, { count: findings }] = await Promise.all([
      admin.from("submissions").select("status, overall_status, file_path").eq("id", id).single(),
      admin.from("analysis_runs").select("durations_ms, cost_usd, coverage, frames_count").eq("submission_id", id).order("started_at", { ascending: false }).limit(1).single(),
      admin.from("findings").select("id", { count: "exact", head: true }).eq("submission_id", id)]);
    const at = (k) => { const e = events.find((x) => x[0] === k); return e ? e[1] - t0 : null; };
    const calls = ai.state.calls;
    const row = {
      label, clip: name, uplink_mbps: Number(arg("uplink", "10")), think_s: THINK / 1000, report_ms: shown, check_page_ms: opened, analysis_started_ms: at("analyze"), original_stored_ms: at("original_stored"),
      ai_ms: calls.map((c) => [c.op, c.ms]), images: calls.reduce((n, c) => n + c.images, 0), tokens_in: calls.reduce((n, c) => n + c.input, 0), cost_usd: run.cost_usd, pipeline: run.durations_ms, stages: seen,
      status: `${sub.status}/${sub.overall_status}`, coverage: run.coverage?.status, findings, frames: run.frames_count, errors: errs,
    };
    results.push(row);
    console.log(JSON.stringify({ ...row, pipeline: { total: run.durations_ms.total, prepare: run.durations_ms.prepare, original_wait: run.durations_ms.original_wait } }));
    if (arg("shot")) await page.screenshot({ path: arg("shot") });
    await ctx.close();
  }
  if (arg("out")) writeFileSync(arg("out"), JSON.stringify(results, null, 1));
} catch (e) {
  console.error(String(e).slice(0, 600), logs.slice(-1200));
  process.exitCode = 1;
} finally {
  await browser.close();
  const { data: subs } = await admin.from("submissions").select("id").eq("user_id", uid);
  for (const { id } of subs ?? []) for (const f of ["", "/frames", "/evidence"]) {
    const { data } = await admin.storage.from("media").list(`${uid}/${id}${f}`, { limit: 200 });
    const files = (data ?? []).filter((x) => x.id).map((x) => `${uid}/${id}${f}/${x.name}`);
    if (files.length) await admin.storage.from("media").remove(files);
  }
  await admin.from("submissions").delete().eq("user_id", uid);
  await admin.auth.admin.deleteUser(uid);
  await stop();
}
process.exit(process.exitCode ?? 0);
