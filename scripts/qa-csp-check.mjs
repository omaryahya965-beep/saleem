// QA: validates a Content-Security-Policy against a PRODUCTION build served locally (no Vite), on the isolated stack.
//   node scripts/isolated-stack.mjs run -- node scripts/qa-csp-check.mjs [port=4180]
// Needs a build pointed at the isolated stack: QA_DIST (e.g. D:\saleem-shots\qa2\dist-iso, built with
// scripts/perf-build-iso.mjs so C: stays free) or frontend/dist. Heavy (browser): hold .iso/heavy.lock.
// The policy is read from frontend/vercel.json (the header Vercel would send) or, when that has none, from
// PROPOSED_CSP below. https://*.supabase.co / wss://*.supabase.co are mapped to the isolated API origin, which is the
// only difference from the hosted header. Serves dist like vercel.json does (assets as files, everything else
// spa.html → index.html), visits public pages, then signs in through the real demo-login broker (owner, individual)
// and visits app pages. Every CSP violation (securitypolicyviolation event + console) is reported; exit 1 if any.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { serveDist } from "./qa-serve-dist.mjs";

export const PROPOSED_CSP = [
  "default-src 'self'",
  // The one inline script in index.html (language boot): LF and CRLF checkouts hash differently, both listed.
  "script-src 'self' 'sha256-EHgHX/bAyQbxa3aAD+/RWhdqenH8YvGwXcHHeI79Ass=' 'sha256-T7f+i28iYEPEKmrkS4vFqaL+sWYHmIizuNL5glTknwc=' 'wasm-unsafe-eval'",
  // Prerendered snapshots and Radix/sonner set style attributes.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "media-src 'self' blob: https://*.supabase.co",
  // Vite inlines the small font subsets (< 4 KB) as data: URIs.
  "font-src 'self' data:",
  // Supabase REST/Auth/Storage/Functions + Realtime; local Piper TTS (Hugging Face voices, onnxruntime + piper wasm).
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://huggingface.co https://*.huggingface.co https://*.hf.co https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const apiUrl = (process.env.SUPABASE_LOCAL_URL ?? "").replace(/\/$/, "");
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d$/.test(apiUrl)) {
  console.error("qa-csp-check: run through `node scripts/isolated-stack.mjs run -- node scripts/qa-csp-check.mjs`");
  process.exit(2);
}
const port = Number(process.argv[2] ?? 4180);
const dist = path.resolve(process.env.QA_DIST ?? "frontend/dist");
const vercel = JSON.parse(fs.readFileSync("frontend/vercel.json", "utf8"));
const shipped = vercel.headers?.flatMap((h) => h.headers).find((h) => h.key.toLowerCase() === "content-security-policy")?.value;
const policy = shipped ?? PROPOSED_CSP;
const ws = apiUrl.replace(/^http/, "ws");
const localPolicy = policy.replaceAll("https://*.supabase.co", apiUrl).replaceAll("wss://*.supabase.co", ws);
console.log(`policy source: ${shipped ? "frontend/vercel.json" : "PROPOSED_CSP (not shipped)"}`);

// The build must point at the isolated stack, otherwise the check would talk to another backend.
const bundle = fs.readdirSync(path.join(dist, "assets")).filter((f) => f.endsWith(".js"));
const pointsHere = bundle.some((f) => fs.readFileSync(path.join(dist, "assets", f), "utf8").includes(apiUrl));
if (!pointsHere) {
  console.error(`frontend/dist was not built for ${apiUrl}; build it through scripts/e2e-iso.mjs first`);
  process.exit(2);
}

// Served like Vercel (scripts/qa-serve-dist.mjs); the CSP header goes on every HTML response.
const server = await serveDist(dist, port, { "Content-Security-Policy": localPolicy });
const base = `http://127.0.0.1:${port}`;

const browser = await chromium.launch();
const violations = [];
const errors = [];
let visited = 0;
async function visit(page, route, label) {
  await page.goto(`${base}${route}`, { waitUntil: "load" });
  await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 30000 }).catch(() => errors.push(`${label} ${route}: app never ready`));
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  visited++;
}
function watch(page, label) {
  page.on("console", (m) => {
    const t = m.text();
    if (/Content Security Policy|Refused to/i.test(t)) violations.push(`${label}: ${t.slice(0, 300)}`);
    else if (m.type() === "error") errors.push(`${label}: ${t.slice(0, 200)}`);
  });
  page.on("pageerror", (e) => errors.push(`${label}: ${e.message.slice(0, 200)}`));
}
async function newPage(label, lang = "ar") {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((l) => {
    localStorage.setItem("saleem-lang", l);
    document.addEventListener("securitypolicyviolation", (e) =>
      console.error(`Refused to load (CSP ${e.violatedDirective}): ${e.blockedURI} at ${e.sourceFile}:${e.lineNumber}`),
    );
  }, lang);
  const page = await ctx.newPage();
  watch(page, label);
  return { ctx, page };
}

const PUBLIC = ["/", "/individuals", "/business", "/pricing", "/sample", "/rules", "/rules/COM-01", "/login", "/login?demo=individual", "/signup", "/signup?plan=creator&interval=month", "/legal/terms",
  "/checks/d0000000-0000-0000-0000-000000000001", "/checks/d0000000-0000-0000-0000-000000000002/log",
  "/verify/d0000000-0000-0000-0000-000000000002", "/share/not-a-token"];
for (const lang of ["ar", "en"]) {
  const { ctx, page } = await newPage(`public-${lang}`, lang);
  for (const r of PUBLIC) await visit(page, r, `public-${lang}`);
  // Sample video playback (media-src) and the QR code on the log page.
  await page.goto(`${base}/sample`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  await page.locator("video").first().evaluate((v) => v.play().catch(() => {})).catch(() => {});
  await page.waitForTimeout(1500);
  await ctx.close();
}

async function demo(persona, routes) {
  const { ctx, page } = await newPage(`demo-${persona}`);
  const res = await fetch(`${apiUrl}/functions/v1/demo-login`, {
    method: "POST",
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, "content-type": "application/json" },
    body: JSON.stringify({ persona }),
  });
  if (!res.ok) {
    errors.push(`demo-login ${persona}: HTTP ${res.status}`);
    return ctx.close();
  }
  await res.body?.cancel();
  // Sign in through the real UI so the session is created by the app itself (D249 entry page: company roles are
  // listed by default; the individual demo has its own tab).
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  await page.getByTestId(persona === "individual" ? "demo-audience-individual" : "demo-open").click().catch(() => {});
  const btn = page.getByTestId(`demo-enter-${persona}`);
  if (!(await btn.isVisible().catch(() => false))) await page.getByTestId("demo-advanced-toggle").click().catch(() => {});
  await btn.click({ timeout: 10000 }).catch(() => errors.push(`demo-${persona}: no demo button`));
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 }).catch(() => errors.push(`demo-${persona}: sign-in did not leave /login`));
  for (const r of routes) await visit(page, r, `demo-${persona}`);
  await ctx.close();
}
await demo("owner", ["/dashboard", "/promotions", "/new", "/queue", "/rules", "/rules/COM-01", "/roles", "/features", "/billing", "/billing?plan=business&interval=month", "/pricing", "/settings", "/ask", "/company-rules", "/analytics", "/audit", "/checks/d0000000-0000-0000-0000-000000000001"]);
await demo("individual", ["/dashboard", "/new", "/promotions", "/archive", "/billing", "/billing?plan=creator&interval=month", "/studio", "/ask", "/settings", "/rules", "/rules/MAW-01"]);

// QA-3: a real video upload through /new under the policy (browser frame/audio extraction: blob:, workers, wasm,
// storage upload), then its report with the video played and seeked. The isolated stack runs the deterministic test
// provider (no paid AI): the report must say the speech was not transcribed in test mode, never «no speech».
if (!process.argv.includes("--no-upload")) {
  const { ctx, page } = await newPage("upload-individual");
  try {
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  await page.getByTestId("demo-audience-individual").click();
  await page.getByTestId("demo-enter-individual").click();
  await page.waitForURL(/\/dashboard/, { timeout: 30000 });
  await page.goto(`${base}/new`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  await page.locator('input[type="file"]').first().setInputFiles(path.resolve("backend/tests/fixtures/synthetic/slimming-tea-ar.webm"));
  await page.waitForTimeout(6000); // browser extraction of frames/audio
  const next = page.locator("[data-testid=wizard-next]:visible");
  await next.click({ timeout: 60000 });
  // Step 2: the individual's usual channel is preselected (chips); choose Snapchat only if the step asks for one.
  await page.getByText(/أين سي|Where will/).first().waitFor({ timeout: 30000 });
  await next.click();
  if (!(await page.getByTestId("review-summary").waitFor({ timeout: 4000 }).then(() => true, () => false))) {
    await page.getByRole("button", { name: /سناب|Snapchat/ }).or(page.getByRole("checkbox", { name: /سناب|Snapchat/ })).first().click();
    await next.click();
  }
  await page.getByTestId("review-summary").waitFor({ timeout: 30000 });
  await page.getByRole("checkbox").last().check();
  await page.locator("[data-testid=start-analysis]:visible").first().click();
  await page.waitForURL(/\/(checks|promotions)\//, { timeout: 180000 });
  visited++;
  const landed = page.url();
  // Wait for the analysis to finish and the report (with its video) to render.
  await page.getByTestId("transcript-panel").or(page.locator("main video")).first().waitFor({ timeout: 180000 }).catch(() => errors.push(`upload: no report after 180 s at ${page.url()}`));
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  const v = page.locator("main video").first();
  if (await v.count()) {
    await v.evaluate((el) => { el.muted = true; return el.play().catch(() => {}); }).catch(() => {});
    await page.waitForTimeout(1500);
    await v.evaluate((el) => { el.currentTime = 1; }).catch(() => {});
  } else errors.push("upload: report has no video element");
  const text = await page.locator("main").innerText().catch(() => "");
  console.log(`upload landed on ${landed.replace(base, "")}; test-mode note: ${/test mode|وضع الاختبار|الاختبار/.test(text) ? "yes" : "NO"}; «لا يوجد كلام»: ${text.includes("لا يوجد كلام") ? "PRESENT (bug)" : "absent"}`);
  await page.screenshot({ path: "D:/saleem-shots/qa3/csp-upload-report.png", fullPage: false }).catch(() => {});
  } catch (e) {
    errors.push(`upload: ${String(e.message ?? e).split("\n")[0]} at ${page.url()}`);
    await page.screenshot({ path: "D:/saleem-shots/qa3/csp-upload-fail.png", fullPage: true }).catch(() => {});
  }
  await ctx.close();
}

await browser.close();
server.close();
console.log(`visited ${visited} page loads`);
for (const v of [...new Set(violations)]) console.log(`CSP  ${v}`);
for (const e of [...new Set(errors)]) console.log(`ERR  ${e}`);
console.log(`${new Set(violations).size} CSP violations, ${new Set(errors).size} other console errors`);
process.exit(violations.length ? 1 : 0);
