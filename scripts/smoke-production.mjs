// Post-deployment smoke suite: read-only, any deployed URL. Run it after every deployment.
//   node scripts/smoke-production.mjs https://saleem-app.vercel.app
//   node scripts/smoke-production.mjs <url> --demo     also enters the individual and reviewer demos. That is a normal
//                                                      visitor action, but it WRITES a demo-session row on the server.
// Without --demo it only requests public pages: no form is submitted, nothing is created. Exit code 1 if a check fails.
import { chromium } from "@playwright/test";

const base = (process.argv.slice(2).find((a) => !a.startsWith("--")) ?? process.env.SMOKE_URL ?? "").replace(/\/$/, "");
if (!/^https?:\/\//.test(base)) {
  console.error("usage: node scripts/smoke-production.mjs <https://deployed-url> [--commit=<sha>] [--demo]");
  process.exit(2);
}
let failed = 0;
const report = (ok, name, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? `: ${detail}` : ""}`);
};
const check = async (name, run) => {
  try {
    report(true, name, await run());
  } catch (e) {
    report(false, name, e.message.split("\n")[0].slice(0, 200));
  }
};
const must = (ok, message) => {
  if (!ok) throw new Error(message);
};
const get = async (path) => {
  const started = performance.now();
  const res = await fetch(base + path, { redirect: "manual" });
  const body = await res.text();
  return { res, body, ms: Math.round(performance.now() - started) };
};

const home = await get("/");
await check("home page answers", () => {
  must(home.res.status === 200, `status ${home.res.status}`);
  return `${home.ms} ms`;
});
await check("security headers", () => {
  for (const h of ["content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy"]) must(home.res.headers.get(h), `${h} is missing`);
  return "CSP, nosniff, frame and referrer policy present";
});
await check("the build prerendered every public page", async () => {
  const { res, body } = await get("/prerender-status.json");
  must(res.status === 200 && body.startsWith("{"), "prerender-status.json is missing: this deployment was built without scripts/prerender.mjs");
  const s = JSON.parse(body);
  must(s.state === "complete", `${s.state}, ${s.pages} of ${s.expected} pages; ${s.missing.slice(0, 3).map((m) => `${m.route}: ${m.reason}`).join("; ")}`);
  // A failed build leaves the previous deployment online, and that one would pass every check here.
  const wanted = process.argv.slice(2).find((a) => a.startsWith("--commit="))?.slice(9);
  if (wanted) must(s.commit?.startsWith(wanted), `the site runs commit ${s.commit?.slice(0, 7) ?? "unknown"}, not ${wanted}`);
  return `${s.pages}/${s.expected} pages (commit ${s.commit?.slice(0, 7) ?? "unknown"}, Chromium ${s.chromium}, ${s.seconds} s)`;
});
for (const path of ["/", "/pricing", "/login", "/rules", "/sample", "/legal/privacy"])
  await check(`${path} has its content before any script runs`, async () => {
    const { body } = await get(path);
    const at = body.indexOf('id="prerender"');
    must(at > 0, `only the empty shell is served (${body.length} bytes): see «PRERENDER» in the build log`);
    const html = body.slice(at).replace(/<script[\s\S]*?<\/script>/g, "");
    const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1].replace(/<[^>]+>/g, "").trim();
    const words = html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
    must(heading && words > 80, `no real content (${words} words, heading: ${heading ?? "none"})`);
    return `«${heading}», ${words} words`;
  });
await check("scripts are cached for a year and exist", async () => {
  const file = /src="(\/assets\/[^"]+\.js)"/.exec(home.body)?.[1];
  must(file, "no script in the page");
  const { res } = await get(file);
  must(res.status === 200 && /immutable/.test(res.headers.get("cache-control") ?? ""), `status ${res.status}, ${res.headers.get("cache-control")}`);
  return file;
});
await check("sample pictures are cached for a day", async () => {
  const res = await fetch(`${base}/sample/nada-v1-poster.jpg`, { method: "HEAD" });
  must(res.ok && /max-age=86400/.test(res.headers.get("cache-control") ?? ""), `status ${res.status}, ${res.headers.get("cache-control")}`);
});

await check("HTML is never cached by browsers", () => {
  must(/max-age=0|no-cache/.test(home.res.headers.get("cache-control") ?? ""), home.res.headers.get("cache-control"));
  return home.res.headers.get("cache-control");
});
await check("deep links reach the app", async () => {
  for (const path of ["/dashboard", "/promotions/00000000-0000-4000-8000-000000000000"]) must((await get(path)).res.status === 200, `${path} does not answer 200`);
  return "/dashboard, /promotions/<id>";
});

const browser = await chromium.launch();
/** `answer`: the page also has to receive this from the database (its HTML already holds an earlier copy). */
async function visit(name, path, ready, { viewport = { width: 1366, height: 900 }, answer } = {}) {
  await check(name, async () => {
    const context = await browser.newContext({ locale: "ar-SA", viewport });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
    await page.addInitScript(() => {
      window.__lcp = 0;
      new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__lcp = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true });
    });
    const live = answer && page.waitForResponse((r) => r.url().includes(answer) && r.request().method() !== "OPTIONS", { timeout: 25000 }).catch(() => null);
    try {
      await page.goto(base + path, { waitUntil: "load" });
      await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 20000 });
      await page.locator(`#root ${ready}`).first().waitFor({ timeout: 20000 });
      await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0 && window.__lcp > 0, null, { timeout: 5000 }).catch(() => {});
      if (answer) must((await live)?.ok(), `no good answer to ${answer}`);
      const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      must(side <= 1, `scrolls sideways by ${side}px`);
      must(!errors.length, `errors: ${errors.slice(0, 2).join(" | ")}`);
      const v = await page.evaluate(() => ({ fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0), lcp: Math.round(window.__lcp) }));
      return `first paint ${v.fcp} ms, largest ${v.lcp} ms`;
    } finally {
      await context.close();
    }
  });
}
await visit("home renders without errors", "/", "main h1");
await visit("home on a phone", "/", "main h1", { viewport: { width: 390, height: 844 } });
await visit("plans come from the database", "/pricing", "[data-testid=plan-cta-free]", { answer: "/rpc/plan_catalog" });
await visit("rulebook comes from the database", "/rules", "main a[href^='/rules/']");
await visit("sample report", "/sample", "main h1");
await visit("demo login page", "/login", "[data-testid=demo-roles]");

if (process.argv.includes("--demo"))
  for (const role of ["individual", "reviewer"])
    await check(`${role} demo: enter, open the list, sign out`, async () => {
      const context = await browser.newContext({ locale: "ar-SA", viewport: { width: 1366, height: 900 } });
      const page = await context.newPage();
      try {
        await page.goto(`${base}/login`);
        await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
        await page.getByTestId(role === "individual" ? "demo-audience-individual" : "demo-open").click();
        const started = Date.now();
        await page.getByTestId(`demo-enter-${role}`).click();
        await page.waitForURL("**/dashboard", { timeout: 30000 });
        await page.locator("main h1").first().waitFor();
        const ms = Date.now() - started;
        await page.locator(`[data-testid=app-sidebar] [data-testid=nav-${role === "individual" ? "promotions" : "queue"}]`).first().click();
        await page.locator("main h1").first().waitFor();
        await page.getByTestId("account-menu").click();
        await page.getByTestId("account-menu-content").getByRole("menuitem").last().click();
        await page.waitForURL((u) => u.pathname === "/", { timeout: 15000 });
        return `dashboard after ${ms} ms`;
      } finally {
        await context.close();
      }
    });
await browser.close();
console.log(failed ? `\n${failed} check(s) FAILED on ${base}` : `\nall checks passed on ${base}`);
process.exit(failed ? 1 : 0);
