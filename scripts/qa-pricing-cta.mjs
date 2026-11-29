// QA (owner §8, SALEEM_BUSINESS_MODEL.md §2.1): every pricing CTA in a real browser against a production build on the
// isolated stack, end to end. Signed out: Free → /login?demo=individual (individual demo panel); Creator / Pro →
// /signup?plan= (plan kept) → /welcome?plan= → /billing?plan= order summary → simulated checkout → plan active;
// Team / Business → business sign-up → /welcome (organisation) → /billing?plan= → simulated checkout; Enterprise →
// contract panel. Signed in (demo accounts, no checkout on the shared demo data): straight to /billing?plan=, free →
// /dashboard, /login?plan= and /signup?plan= redirect to the order summary.
// Creates throw-away qa-cta-* users on the isolated stack only (test mode, no payment provider).
//   node scripts/qa-pricing-cta.mjs http://127.0.0.1:4183
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://127.0.0.1:4183";
if (!/^http:\/\/(127\.0\.0\.1|localhost):(4\d{3}|3200)$/.test(base)) {
  console.error("qa-pricing-cta: local build only");
  process.exit(2);
}
const shots = process.env.QA_SHOTS ?? "D:\\saleem-shots\\qa3\\pricing";
mkdirSync(shots, { recursive: true });
const stamp = Date.now().toString(36);
const browser = await chromium.launch();
let failed = 0;
const results = [];

async function step(name, fn) {
  const ctx = await browser.newContext({ locale: "ar", viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("saleem-lang", "ar"));
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 120)}`));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.status() !== 406 && /\/(rest|functions|auth)\/v1\//.test(r.url()))
      errs.push(`HTTP ${r.status()} ${r.url().replace(/\?.*$/, "").slice(-60)}`);
  });
  try {
    const note = await fn(page);
    if (errs.length) throw new Error(errs.join("; "));
    results.push(`✓ ${name}${note ? ` — ${note}` : ""}`);
  } catch (e) {
    failed++;
    results.push(`✗ ${name}: ${String(e.message ?? e).split("\n")[0].slice(0, 300)} @ ${page.url().replace(base, "")}`);
    await page.screenshot({ path: `${shots}\\fail-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
  }
  console.log(results.at(-1));
  await ctx.close();
}

const ready = (page) => page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 30000 });
const path = (page) => new URL(page.url()).pathname + new URL(page.url()).search;

async function pricing(page, { business = false, year = false } = {}) {
  await page.goto(`${base}/pricing`);
  await ready(page);
  if (business) await page.getByTestId("pricing-tab-business").click();
  if (year) await page.getByTestId("pricing-interval-year").click();
}

async function signup(page, name) {
  await page.getByTestId("entry-plan").waitFor({ timeout: 15000 });
  await page.locator("input[autocomplete=name]").fill(`QA ${name}`);
  await page.locator("input[autocomplete=email]").fill(`qa-cta-${name}-${stamp}@example.test`);
  await page.locator("input[autocomplete=new-password]").fill(`Qa-${stamp}-${name}-pw!`);
  await page.getByTestId("signup-submit").click();
  await page.waitForURL(/\/welcome/, { timeout: 30000 });
  await page.getByTestId("welcome-plan").waitFor({ timeout: 15000 });
}

async function checkout(page, plan, interval, total) {
  await page.waitForURL(new RegExp(`/billing\\?.*plan=${plan}\\b`), { timeout: 30000 });
  if (!path(page).includes(`interval=${interval}`)) throw new Error(`interval lost: ${path(page)}`);
  await page.getByTestId("checkout-summary").waitFor({ timeout: 20000 });
  const shown = (await page.getByTestId("checkout-total").innerText()).replace(/[^\d.,٠-٩٫]/g, "");
  await page.screenshot({ path: `${shots}\\summary-${plan}-${interval}.png` });
  await page.getByTestId("checkout-confirm").click();
  await page.getByTestId("checkout-summary").waitFor({ state: "detached", timeout: 20000 });
  await page.getByTestId("billing-plan-name").waitFor({ timeout: 15000 });
  const name = await page.getByTestId("billing-plan-name").innerText();
  const hist = await page.getByTestId("billing-history").innerText().catch(() => "");
  return `total shown ${shown} (expected ${total}), plan now «${name.trim()}», history ${hist ? "has an invoice" : "empty"}`;
}

// ---- signed out
if (!process.argv.includes("--signed-in-only")) {
await step("free → individual demo entry", async (page) => {
  await pricing(page);
  await page.getByTestId("plan-cta-free").click();
  await page.waitForURL(/\/login\?demo=individual/, { timeout: 15000 });
  await page.getByTestId("demo-individual-panel").waitFor({ timeout: 10000 });
  await page.getByTestId("demo-enter-individual").click();
  await page.waitForURL(/\/dashboard/, { timeout: 30000 });
  await page.getByTestId("personal-dashboard").waitFor({ timeout: 20000 });
  return "demo entry opens the creator home";
});
await step("creator (monthly) → sign-up → welcome → order summary → simulated checkout", async (page) => {
  await pricing(page);
  await page.getByTestId("plan-cta-creator").click();
  await page.waitForURL(/\/signup\?.*plan=creator\b/, { timeout: 15000 });
  await signup(page, "creator");
  await page.getByTestId("welcome-personal-create").click();
  return checkout(page, "creator", "month", "67.85");
});
await step("pro (yearly) → sign-up → welcome → order summary → simulated checkout", async (page) => {
  await pricing(page, { year: true });
  await page.getByTestId("plan-cta-creator_pro").click();
  await page.waitForURL(/\/signup\?.*plan=creator_pro.*interval=year|\/signup\?.*interval=year.*plan=creator_pro/, { timeout: 15000 });
  await signup(page, "pro");
  await page.getByTestId("welcome-personal-create").click();
  return checkout(page, "creator_pro", "year", "1713.50");
});
for (const plan of ["team", "business"])
  await step(`${plan} → business sign-up → organisation → order summary → simulated checkout`, async (page) => {
    await pricing(page, { business: true });
    await page.getByTestId(`plan-cta-${plan}`).click();
    await page.waitForURL(new RegExp(`/signup\\?.*plan=${plan}\\b`), { timeout: 15000 });
    if (!path(page).includes("intent=business")) throw new Error(`no intent=business: ${path(page)}`);
    await signup(page, plan);
    await page.getByTestId("welcome-org-name").fill(`QA ${plan} ${stamp}`);
    await page.getByTestId("welcome-org-create").click();
    return checkout(page, plan, "month", plan === "team" ? "918.85" : "2863.50");
  });
await step("enterprise → contract panel", async (page) => {
  await pricing(page, { business: true });
  await page.getByTestId("plan-cta-enterprise").click();
  await page.waitForURL(/\/pricing\?audience=business#enterprise/, { timeout: 15000 });
  await page.waitForTimeout(800);
  const box = await page.getByTestId("pricing-enterprise").boundingBox();
  if (!box || box.y > 900 || box.y + box.height < 0) throw new Error(`contract panel not in view (y=${box?.y})`);
  return "contract panel in view";
});

}
// ---- signed in (demo accounts: summary only, no checkout on shared demo data)
async function demo(page, who) {
  await page.goto(`${base}/login`);
  await ready(page);
  if (who === "individual") {
    await page.getByTestId("demo-audience-individual").click();
    await page.getByTestId("demo-enter-individual").click();
  } else {
    if (!(await page.getByTestId("demo-org-panel").isVisible().catch(() => false))) await page.getByTestId("demo-open").click();
    if (!(await page.getByTestId(`demo-enter-${who}`).isVisible())) await page.getByTestId("demo-advanced-toggle").click();
    await page.getByTestId(`demo-enter-${who}`).click();
  }
  await page.waitForURL(/\/dashboard/, { timeout: 30000 });
}
await step("signed-in individual: paid CTA → /billing?plan= summary; free → /dashboard; /login?plan= and /signup?plan= redirect", async (page) => {
  await demo(page, "individual");
  await pricing(page);
  await page.getByTestId("plan-cta-creator_pro").click();
  await page.waitForURL(/\/billing\?.*plan=creator_pro/, { timeout: 15000 });
  await page.getByTestId("checkout-summary").waitFor({ timeout: 20000 });
  await page.screenshot({ path: `${shots}\\signed-in-individual-summary.png` });
  await pricing(page);
  await page.getByTestId("plan-cta-free").click();
  await page.waitForURL(/\/dashboard/, { timeout: 15000 });
  for (const p of ["/login?plan=creator&interval=year", "/signup?plan=creator&interval=year"]) {
    await page.goto(base + p);
    await page.waitForURL(/\/billing\?.*plan=creator/, { timeout: 15000 });
  }
  return "all four routes";
});
await step("signed-in org owner: team CTA → /billing?plan=team summary", async (page) => {
  await demo(page, "owner");
  await pricing(page, { business: true });
  await page.getByTestId("plan-cta-team").click();
  await page.waitForURL(/\/billing\?.*plan=team/, { timeout: 15000 });
  await page.getByTestId("checkout-summary").or(page.getByTestId("billing-mismatch")).first().waitFor({ timeout: 20000 });
  const seats = await page.getByTestId("checkout-seats-blocked").isVisible().catch(() => false);
  await page.screenshot({ path: `${shots}\\signed-in-owner-team.png` });
  return seats ? "summary shows the seat block (demo org has more members than Team allows)" : "summary";
});
await step("signed-in individual opening a business plan → workspace mismatch notice", async (page) => {
  await demo(page, "individual");
  await page.goto(`${base}/billing?plan=team&interval=month`);
  await page.getByTestId("billing-mismatch").waitFor({ timeout: 20000 });
  return "mismatch notice";
});

await browser.close();
console.log(`\n${results.length - failed}/${results.length} pricing journeys passed`);
process.exit(failed ? 1 : 0);
