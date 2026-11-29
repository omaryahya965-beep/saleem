// QA probe: opens pages in ONE headless browser and prints what a test would see (URL after redirects, h1, the
// accessibility snapshot, console errors), optionally signed in with the e2e network mocks. Screenshots go to
// QA_SHOTS (default D:\saleem-shots\qa2\probe). Run on the isolated stack, with the heavy-op lock held:
//   node scripts/isolated-stack.mjs run -- node scripts/qa-probe.mjs [--mock] [--lang=en] [--mobile] [--full] <base> <path>...
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { installMockAuth, installMockPublic } from "./mock-auth.mjs";

if (process.env.SUPABASE_LOCAL_URL) {
  process.env.VITE_SUPABASE_URL = process.env.SUPABASE_LOCAL_URL;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_LOCAL_ANON_KEY;
}
const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
const [base, ...paths] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const lang = flags.includes("--lang=en") ? "en" : "ar";
const mobile = flags.includes("--mobile");
const shots = process.env.QA_SHOTS ?? "D:\\saleem-shots\\qa2\\probe";
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  await ctx.addInitScript((l) => localStorage.setItem("saleem-lang", l), lang);
  await installMockPublic(ctx);
  if (flags.includes("--mock")) await installMockAuth(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`console ${m.text().slice(0, 200)}`));
  page.on("requestfailed", (r) => errors.push(`requestfailed ${r.failure()?.errorText} ${r.url().slice(0, 140)}`));
  page.on("response", (r) => r.status() >= 400 && errors.push(`http ${r.status()} ${r.url().slice(0, 140)}`));
  for (const p of paths) {
    errors.length = 0;
    const t0 = Date.now();
    await page.goto(base + p);
    const ready = await page
      .locator("html[data-app-ready]")
      .waitFor({ state: "attached", timeout: 30000 })
      .then(() => Date.now() - t0, () => "NEVER");
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const h1 = await page.locator("h1").allInnerTexts().catch(() => []);
    console.log(`\n=== ${p} → ${page.url().replace(base, "")}  ready=${ready}ms  h1=${JSON.stringify(h1)}`);
    const ids = await page
      .locator("[data-testid]:visible")
      .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-testid")))]);
    console.log(`testids: ${ids.join(" ")}`);
    if (flags.includes("--full")) {
      const snap = await page.locator("body").ariaSnapshot().catch((e) => String(e));
      console.log(snap.split("\n").slice(0, 200).join("\n"));
    }
    if (errors.length) console.log(`errors:\n  ${[...new Set(errors)].join("\n  ")}`);
    const name = `${lang}-${mobile ? "m" : "d"}-${p.replace(/[^a-z0-9]+/gi, "_").slice(0, 60) || "root"}.png`;
    await page.screenshot({ path: `${shots}\\${name}` }).catch(() => {});
  }
  await ctx.close();
} finally {
  await browser.close();
}
