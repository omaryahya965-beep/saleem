// One-click demo for the nine organisation roles and the individual demo, in a real browser against the real local
// stack (demo-login broker + database), after the D249 redesign:
//   login page → company / individual tab → «الدخول بهذا الدور» → the role's home.
// Per account: the right home (organisation role home with the role chip, or the creator home), the sidebar entries
// the role may see (and none it may not), every sidebar page opens without an error state, a page error or a failed
// API call, the demo chip, the role in the account menu, reload keeps the session, sign-out ends it.
// Then account switching from the workspace card: owner → reviewer → individual → owner, without signing in again.
// Server-side enforcement of every forbidden action is tested by pgTAP p8_roles_matrix and backend workflows.test.ts.
// Needs: the demo seed, functions served with DEMO_MODE=true, a build/server with VITE_DEMO_MODE=true on baseURL.
// Usage: node scripts/check-demo-personas.mjs [baseURL] [--no-pages] [--only=owner,individual]
// Screenshots (each home, desktop) go to QA_SHOTS (default D:\saleem-shots\qa2\personas) when D: exists.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
const base = args.find((a) => !a.startsWith("--")) ?? "http://localhost:3200";
const visitPages = !args.includes("--no-pages");
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const shots = process.env.QA_SHOTS ?? (existsSync("D:\\") ? "D:\\saleem-shots\\qa2\\personas" : "");
if (shots) mkdirSync(shots, { recursive: true });

const ar = JSON.parse(readFileSync(new URL("../frontend/src/i18n/ar.json", import.meta.url), "utf8"));
const ROLE_LABEL = ar.org.roles;
const ESSENTIAL = ["admin", "creator", "reviewer", "external_uploader"];
// Least privilege per role (D168, navModel PAGE_ROLES): what the sidebar must and must not list.
const EXPECT = {
  owner: { home: "role-home", has: ["dashboard", "promotions", "new", "queue", "rules", "team", "roles", "features", "billing", "audit"], not: ["archive"] },
  admin: { home: "role-home", has: ["dashboard", "promotions", "new", "queue", "team", "roles", "features", "billing"], not: ["archive"] },
  compliance_lead: { home: "role-home", has: ["queue", "companyRules", "analytics", "audit", "rules"], not: ["features", "new", "billing"] },
  reviewer: { home: "role-home", has: ["queue", "rules"], not: ["features", "companyRules", "new", "audit", "billing", "team"] },
  legal: { home: "role-home", has: ["queue", "rules"], not: ["features", "new", "analytics", "claims", "billing"] },
  creator: { home: "role-home", has: ["new", "promotions", "rules"], not: ["queue", "features", "audit", "billing", "team"] },
  external_uploader: { home: "role-home", has: ["promotions"], not: ["team", "roles", "claims", "new", "audit", "queue", "rules", "billing"] },
  external_reviewer: { home: "role-home", has: ["promotions"], not: ["team", "roles", "claims", "new", "audit", "queue", "rules", "billing"] },
  viewer: { home: "role-home", has: ["promotions", "audit", "analytics", "team"], not: ["new", "queue", "features", "billing"] },
  individual: { home: "personal-dashboard", has: ["dashboard", "new", "promotions", "studio", "rules", "billing", "settings"], not: ["queue", "team", "features", "audit", "companyRules"] },
};

const browser = await chromium.launch();
let failed = 0;
const watch = (page, sink) => {
  page.on("pageerror", (e) => sink.push(`pageerror: ${e.message.slice(0, 160)}`));
  page.on("response", (r) => {
    const u = r.url();
    // 406 = PostgREST «0 rows» for an optional single row; anything else ≥ 400 on the API is a real failure.
    if (r.status() >= 400 && r.status() !== 406 && /\/(rest|functions|auth)\/v1\//.test(u))
      sink.push(`HTTP ${r.status()} ${r.request().method()} ${u.replace(/\?.*$/, "").slice(-80)}`);
  });
};

async function enter(page, who) {
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 30000 });
  if (who === "individual") {
    await page.getByTestId("demo-audience-individual").click();
    await page.getByTestId("demo-enter-individual").click();
  } else {
    if (!(await page.getByTestId("demo-org-panel").isVisible().catch(() => false)))
      await page.getByTestId("demo-open").click();
    if (!ESSENTIAL.includes(who)) await page.getByTestId("demo-advanced-toggle").click();
    await page.getByTestId(`demo-enter-${who}`).click();
  }
  await page.waitForURL(/\/dashboard/, { timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
}

async function sidebarLinks(page) {
  await page.getByTestId("app-sidebar").waitFor({ timeout: 20000 });
  // Collapsed groups still render their links; read them all.
  return page.locator("[data-testid=app-sidebar] a[data-testid^=nav-]").evaluateAll((as) =>
    as.map((a) => ({ key: a.dataset.testid.replace("nav-", ""), href: a.getAttribute("href") })),
  );
}

async function accountText(page) {
  await page.getByTestId("account-menu").click();
  const txt = await page.getByTestId("account-menu-content").innerText();
  await page.keyboard.press("Escape");
  return txt;
}

for (const [who, exp] of Object.entries(EXPECT)) {
  if (only && !only.includes(who)) continue;
  const ctx = await browser.newContext({ locale: "ar", viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("saleem-lang", "ar"));
  const page = await ctx.newPage();
  const out = [];
  const net = [];
  watch(page, net);
  const t0 = Date.now();
  try {
    await enter(page, who);
    const ms = Date.now() - t0;
    if (!(await page.getByTestId(exp.home).isVisible({ timeout: 20000 }).catch(() => false)))
      out.push(`home ${exp.home} not shown`);
    if (who !== "individual") {
      const chip = await page.getByTestId("role-home").innerText().catch(() => "");
      if (!chip.includes(ROLE_LABEL[who])) out.push(`role chip lacks «${ROLE_LABEL[who]}»`);
    }
    if (shots) await page.screenshot({ path: `${shots}\\home-${who}.png` }).catch(() => {});
    const links = await sidebarLinks(page);
    const nav = links.map((l) => l.key);
    for (const k of exp.has) if (!nav.includes(k)) out.push(`missing nav ${k}`);
    for (const k of exp.not) if (nav.includes(k)) out.push(`unexpected nav ${k}`);
    if ((await page.getByTestId("demo-chip").count()) < 1) out.push("no demo chip");
    const acct = await accountText(page);
    if (who === "individual") {
      if (!acct.includes(ar.workspace.personal)) out.push("account menu lacks the personal workspace");
    } else if (!acct.includes(ROLE_LABEL[who])) out.push(`account menu lacks role «${ROLE_LABEL[who]}»`);
    const homeNet = net.splice(0);
    if (homeNet.length) out.push(`home: ${homeNet.join(", ")}`);
    if (visitPages)
      for (const { key, href } of links) {
        if (!href || key === "dashboard") continue;
        await page.goto(base + href);
        await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
        const path = new URL(page.url()).pathname;
        const errs = await page.locator("[data-testid^=error-]").count();
        const h1 = await page.locator("main h1").first().innerText({ timeout: 8000 }).catch(() => "");
        const problems = net.splice(0);
        if (errs || !h1 || problems.length || !path.startsWith(href.split("?")[0]))
          out.push(`page ${key} (${href} → ${path}): ${errs ? "error state; " : ""}${h1 ? "" : "no h1; "}${problems.join(", ")}`);
      }
    await page.goto(`${base}/dashboard`);
    await page.reload();
    await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
    const kept = await page.getByTestId("account-menu").waitFor({ timeout: 15000 }).then(() => true, () => false);
    if (!/\/dashboard/.test(page.url()) || !kept) out.push(`session lost on reload (url ${new URL(page.url()).pathname})`);
    await page.getByTestId("account-menu").click();
    await page.getByRole("menuitem", { name: "تسجيل الخروج" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/dashboard"), { timeout: 15000 });
    await page.goto(`${base}/dashboard`);
    await page.waitForURL(/\/login/, { timeout: 15000 }).catch(() => out.push("still signed in after sign-out"));
    console.log(`${out.length ? "✗" : "✓"} ${who} (login ${ms} ms): nav=[${nav.join(",")}]${out.length ? "\n    " + out.join("\n    ") : ""}`);
    if (out.length) failed++;
  } catch (e) {
    failed++;
    console.log(`✗ ${who}: ${String(e).split("\n")[0].slice(0, 200)}${out.length ? " | " + out.join("; ") : ""}`);
  }
  await ctx.close();
}

// Account switching from the workspace card (demo sessions change role in one click).
if (!only || only.includes("switch")) {
  const ctx = await browser.newContext({ locale: "ar", viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem("saleem-lang", "ar"));
  const page = await ctx.newPage();
  const out = [];
  try {
    await enter(page, "owner");
    for (const [to, home] of [["reviewer", "role-home"], ["individual", "personal-dashboard"], ["owner", "role-home"]]) {
      await page.locator("[data-testid=app-sidebar] [data-testid=workspace-pill]").first().click();
      await page.getByTestId(`switch-demo-${to}`).click();
      await page.getByTestId(home).waitFor({ timeout: 30000 });
      await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
      const acct = await accountText(page);
      const want = to === "individual" ? ar.workspace.personal : ROLE_LABEL[to];
      if (!acct.includes(want)) out.push(`after switching to ${to} the account menu lacks «${want}»`);
      const nav = (await sidebarLinks(page)).map((l) => l.key);
      for (const k of EXPECT[to].not) if (nav.includes(k)) out.push(`after switching to ${to}: unexpected nav ${k}`);
    }
    console.log(`${out.length ? "✗" : "✓"} switching owner → reviewer → individual → owner${out.length ? ": " + out.join("; ") : ""}`);
    if (out.length) failed++;
  } catch (e) {
    failed++;
    console.log(`✗ switching: ${String(e).split("\n")[0].slice(0, 200)}`);
  }
  await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
