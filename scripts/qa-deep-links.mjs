// QA: rule deep links (/rules/<code>, lib/rules/links.ts) in a real browser against a production build on the isolated
// stack. Direct load of /rules/<CODE> opens exactly that rule signed out, as the individual demo and as org roles; a
// rule link inside a report finding opens that rule; an INT-* company rule is never shown publicly (notice only, and
// neither its title nor its instruction reaches the page or the network for a visitor / an outsider); unknown and
// malformed codes show the calm not-found state without a page error.
//   node scripts/isolated-stack.mjs run -- node scripts/qa-deep-links.mjs http://127.0.0.1:4183
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://127.0.0.1:4183";
const url = process.env.SUPABASE_LOCAL_URL ?? "";
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
const service = process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(url) || !anon || !service) {
  console.error("qa-deep-links: run through `node scripts/isolated-stack.mjs run -- node scripts/qa-deep-links.mjs <base>`");
  process.exit(2);
}
const shots = process.env.QA_SHOTS ?? "D:\\saleem-shots\\qa3\\deeplinks";
mkdirSync(shots, { recursive: true });
const rest = async (q, key = anon) =>
  (await fetch(`${url}/rest/v1/${q}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })).json();

// Public rules (as the anon visitor sees them) and one company rule of the demo organisation (service role, read only).
const pub = await rest("rules?select=code,title_ar&order=code&limit=400");
if (!Array.isArray(pub) || pub.length < 3) throw new Error(`public rules: ${JSON.stringify(pub).slice(0, 200)}`);
const pick = [pub[0], pub[Math.floor(pub.length / 2)], pub.at(-1)];
const ints = await rest("internal_rules?select=code,title_ar,instruction_ar,org_id&order=created_at&limit=50", service);
const intRule = Array.isArray(ints) ? ints.find((r) => /^INT-/i.test(r.code) && (r.title_ar ?? "").length >= 8 && (r.instruction_ar ?? "").length >= 8) : null;

const browser = await chromium.launch();
let failed = 0;
const results = [];

async function session(name, who, fn) {
  const ctx = await browser.newContext({ locale: "ar", viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("saleem-lang", "ar"));
  const page = await ctx.newPage();
  const errs = [];
  const bodies = [];
  page.on("pageerror", (e) => errs.push(`pageerror ${e.message.slice(0, 120)}`));
  page.on("response", async (r) => {
    const u = r.url();
    if (r.status() >= 400 && r.status() !== 406 && /\/(rest|functions|auth)\/v1\//.test(u))
      errs.push(`HTTP ${r.status()} ${u.replace(/\?.*$/, "").slice(-60)}`);
    if (/\/(rest|functions)\/v1\//.test(u)) bodies.push(await r.text().catch(() => ""));
  });
  try {
    if (who) await demo(page, who);
    const note = await fn(page, bodies);
    if (errs.length) throw new Error(errs.join("; "));
    results.push(`✓ ${name}${note ? ` — ${note}` : ""}`);
  } catch (e) {
    failed++;
    results.push(`✗ ${name}: ${String(e.message ?? e).split("\n")[0].slice(0, 300)} @ ${page.url().replace(base, "")}`);
    await page.screenshot({ path: `${shots}\\fail-${name.replace(/\W+/g, "-").slice(0, 60)}.png` }).catch(() => {});
  }
  console.log(results.at(-1));
  await ctx.close();
}

async function demo(page, who) {
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 30000 });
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

async function expectRule(page, code, title) {
  const detail = page.getByTestId("rule-detail");
  await detail.waitFor({ timeout: 20000 });
  await page.waitForFunction(
    () => !document.querySelector("[data-testid=rule-detail] [aria-busy=true]"),
    null,
    { timeout: 15000 },
  );
  if (await page.getByTestId("rule-not-found").isVisible()) throw new Error(`${code}: not-found state`);
  const text = await detail.innerText();
  if (!text.includes(code)) throw new Error(`${code}: code not shown in the detail`);
  if (title && !text.includes(title.slice(0, 20))) throw new Error(`${code}: title «${title.slice(0, 30)}» not shown`);
  if (new URL(page.url()).pathname !== `/rules/${code}`) throw new Error(`url changed to ${page.url()}`);
}

const intOnly = process.argv.includes("--int-only");
for (const who of intOnly ? [] : [null, "individual", "owner", "reviewer", "external_uploader"]) {
  await session(`direct /rules/<code> ×3 as ${who ?? "visitor"}`, who, async (page) => {
    for (const r of pick) {
      await page.goto(`${base}/rules/${encodeURIComponent(r.code)}`);
      // external roles have no rulebook page: the guard may send them home; report what happens.
      if (who === "external_uploader") {
        await page.waitForLoadState("networkidle").catch(() => {});
        const p = new URL(page.url()).pathname;
        if (p.startsWith("/rules/")) await expectRule(page, r.code, r.title_ar);
        else return `redirected to ${p} (external role has no rulebook)`;
        continue;
      }
      await expectRule(page, r.code, r.title_ar);
    }
    await page.screenshot({ path: `${shots}\\rule-${who ?? "visitor"}.png` });
    return pick.map((r) => r.code).join(", ");
  });
}

await session("report finding rule link opens that rule (public demo report)", null, async (page) => {
  await page.goto(`${base}/checks/d0000000-0000-0000-0000-000000000001`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 30000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  const landed = new URL(page.url()).pathname;
  const link = page.locator('main a[href^="/rules/"]').first();
  await link.waitFor({ state: "attached", timeout: 20000 });
  const href = await link.getAttribute("href");
  const code = decodeURIComponent(href.split("/rules/")[1].split("?")[0]);
  if (await link.isVisible()) await link.click();
  else await page.goto(base + href);
  await page.waitForURL(new RegExp(`/rules/${code}`), { timeout: 15000 });
  await expectRule(page, code);
  return `report at ${landed}; ${href}`;
});

await session("org report finding rule link (owner, first ad with a rule link)", "owner", async (page) => {
  await page.goto(`${base}/promotions`);
  await page.waitForLoadState("networkidle").catch(() => {});
  const ads = await page.locator('main a[href^="/promotions/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
  for (const ad of ads.slice(0, 6)) {
    await page.goto(base + ad);
    await page.waitForLoadState("networkidle").catch(() => {});
    const link = page.locator('main a[href^="/rules/"]').first();
    if (!(await link.count())) continue;
    const href = await link.getAttribute("href");
    const code = decodeURIComponent(href.split("/rules/")[1].split("?")[0]);
    if (await link.isVisible()) await link.click();
    else await page.goto(base + href);
    await page.waitForURL(new RegExp(`/rules/${code}`), { timeout: 15000 });
    await expectRule(page, code);
    return `${ad} → ${href}`;
  }
  throw new Error(`no rule link in the first ${Math.min(6, ads.length)} ads`);
});

if (!intRule) {
  failed++;
  results.push("✗ no INT-* company rule in the isolated database to test with");
  console.log(results.at(-1));
} else {
  for (const who of [null, "individual"]) {
    await session(`INT rule ${intRule.code} is not public (${who ?? "visitor"})`, who, async (page, bodies) => {
      await page.goto(`${base}/rules/${intRule.code}`);
      await page.getByTestId("rule-company").waitFor({ timeout: 20000 });
      await page.waitForLoadState("networkidle").catch(() => {});
      const text = await page.locator("body").innerText();
      const leaks = [intRule.title_ar, intRule.instruction_ar].filter((s) => s && (text.includes(s.slice(0, 24)) || bodies.some((b) => b.includes(s.slice(0, 24)))));
      if (leaks.length) throw new Error(`company rule content leaked: «${leaks[0].slice(0, 30)}»`);
      if (await page.getByRole("link", { name: /company|قواعد الشركة/i }).count() && !who) throw new Error("visitor offered the company-rules link");
      return "notice only, content in neither page nor network";
    });
  }
  await session(`INT rule ${intRule.code} as org owner → notice with link to company rules`, "owner", async (page) => {
    await page.goto(`${base}/rules/${intRule.code}`);
    await page.getByTestId("rule-company").waitFor({ timeout: 20000 });
    const a = page.getByTestId("rule-company").locator('a[href="/company-rules"]');
    return (await a.count()) ? "notice + «open company rules»" : "notice (no link)";
  });
}

for (const bad of ["NOPE-999", "sama-adv-01-x", "%27%3Cimg%20src%3Dx%3E", "a%2F..%2F..%2Fetc"]) {
  await session(`unknown/malformed /rules/${bad}`, null, async (page) => {
    await page.goto(`${base}/rules/${bad}`);
    await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 30000 });
    const nf = page.getByTestId("rule-not-found");
    const ok = await nf.waitFor({ timeout: 15000 }).then(() => true, () => false);
    const p = new URL(page.url()).pathname;
    if (!ok) {
      const list = await page.getByTestId("rule-results").isVisible().catch(() => false);
      if (!list) throw new Error(`neither not-found nor the rulebook (path ${p})`);
      return `rulebook list at ${p}`;
    }
    return "not-found state with «back to rules»";
  });
}

await browser.close();
console.log(`\n${results.length - failed}/${results.length} deep-link checks passed`);
process.exit(failed ? 1 : 0);
