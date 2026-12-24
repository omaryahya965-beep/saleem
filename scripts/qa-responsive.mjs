// QA: every requested width, Arabic (RTL) and English (LTR), in one browser engine, against a production build on the
// ISOLATED stack. For each page and width: horizontal overflow, content cut off at the side, empty page, page errors, and
// touch targets under 24 px on phones. With AXE_PATH=<axe.min.js> also a WCAG 2 A/AA scan (phone and desktop width).
//   node scripts/isolated-stack.mjs run -- node scripts/qa-responsive.mjs http://127.0.0.1:4183 --engine=chromium [--out=<dir for screenshots>]
import * as pw from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const base = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:4183";
const engine = arg("engine", "chromium");
const out = arg("out", "");
if (process.env.SALEEM_ISO !== "1") throw new Error("isolated stack only: node scripts/isolated-stack.mjs run -- …");
if (out) mkdirSync(out, { recursive: true });
const WIDTHS = [320, 360, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1536, 1920, 2560];
const SHOTS = new Set([320, 390, 768, 1366, 2560]);
const PUBLIC = ["/", "/pricing", "/login", "/signup", "/rules", "/sample"];
const APP = { owner: ["/dashboard", "/promotions", "/queue", "/products", "/analytics", "/billing", "/new", "AD"], individual: ["/dashboard", "/promotions", "/studio", "/settings"] };
const axe = process.env.AXE_PATH && existsSync(process.env.AXE_PATH) ? process.env.AXE_PATH : "";

const browser = await pw[engine].launch();
const problems = [];
const a11y = new Map();
let checks = 0;

async function enter(page, persona) {
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  if (persona === "individual") await page.getByTestId("demo-audience-individual").click();
  else {
    await page.getByTestId("demo-open").click();
    if (!(await page.getByTestId(`demo-enter-${persona}`).isVisible())) await page.getByTestId("demo-advanced-toggle").click();
  }
  await page.getByTestId(`demo-enter-${persona}`).click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
}
async function sweep(page, who, lang, route) {
  await page.setViewportSize({ width: 1366, height: 900 });
  if (route === "AD") {
    await page.goto(`${base}/promotions`);
    await page.locator("main a[href*='/promotions/']").last().waitFor();
    route = await page.locator("main a[href*='/promotions/']").last().getAttribute("href");
  }
  await page.goto(base + route);
  await page.locator("main h1, main h2").first().waitFor({ timeout: 20000 }).catch(() => problems.push(`${engine} ${lang} ${who} ${route}: no heading after 20 s`));
  await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
    const r = await page.evaluate((phone) => {
      const de = document.documentElement;
      const w = de.clientWidth;
      const scrolls = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };
      const seen = (el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0 && b.width > 0 && b.height > 0; };
      const cut = [...document.querySelectorAll("main *, header *")].filter((el) => { const b = el.getBoundingClientRect(); return (b.right > w + 1 || b.left < -1) && seen(el) && !el.closest(".sr-only,[aria-hidden=true]") && !scrolls(el); });
      const small = phone ? [...document.querySelectorAll("main button, header button, nav a, main a[class*=h-]")].filter((el) => { const b = el.getBoundingClientRect(); return seen(el) && !el.closest(".sr-only,[inert]") && (b.height < 24 || b.width < 24); }) : [];
      const name = (el) => `${el.tagName.toLowerCase()}${el.dataset?.testid ? `[${el.dataset.testid}]` : ""} «${(el.textContent ?? "").trim().slice(0, 24)}»`;
      return { over: de.scrollWidth - w, cut: cut.slice(0, 2).map(name), small: small.slice(0, 2).map(name), empty: (document.querySelector("main")?.innerText ?? "").trim().length < 10, dir: de.dir };
    }, width < 768);
    checks++;
    const at = `${engine} ${lang} ${who} ${route} @${width}`;
    if (r.over > 1) problems.push(`${at}: scrolls sideways by ${r.over}px`);
    if (r.cut.length) problems.push(`${at}: cut off: ${r.cut.join(", ")}`);
    if (r.small.length) problems.push(`${at}: small target: ${r.small.join(", ")}`);
    if (r.empty) problems.push(`${at}: empty page`);
    if (r.dir !== (lang === "ar" ? "rtl" : "ltr")) problems.push(`${at}: direction ${r.dir}`);
    if (out && SHOTS.has(width)) await page.screenshot({ path: path.join(out, `${engine}-${lang}-${who}-${route.replace(/[^a-z0-9]+/gi, "_").slice(0, 24)}-${width}.png`) });
    if (axe && (width === 390 || width === 1366)) {
      if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: axe });
      const found = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] })).violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes[0].target.join(" ").slice(0, 110), why: v.nodes[0].any[0]?.message?.slice(0, 160) ?? "" })));
      for (const v of found) {
        const e = a11y.get(v.id) ?? { impact: v.impact, nodes: 0, where: new Set(), sample: v.sample, why: v.why };
        e.nodes += v.n;
        e.where.add(`${lang} ${route}@${width}`);
        a11y.set(v.id, e);
      }
    }
  }
}
for (const lang of ["ar", "en"])
  for (const who of ["visitor", ...Object.keys(APP)]) {
    const context = await browser.newContext({ locale: lang === "ar" ? "ar-SA" : "en-US", bypassCSP: Boolean(axe) });
    await context.addInitScript((l) => localStorage.setItem("saleem-lang", l), lang);
    const page = await context.newPage();
    page.on("pageerror", (e) => problems.push(`${engine} ${lang} ${who} ${new URL(page.url()).pathname}: page error ${e.message.slice(0, 160)}`));
    try {
      if (who !== "visitor") await enter(page, who);
      for (const route of who === "visitor" ? PUBLIC : APP[who]) await sweep(page, who, lang, route);
    } catch (e) {
      problems.push(`${engine} ${lang} ${who}: stopped: ${e.message.split("\n")[0]}`);
    }
    await context.close();
  }
await browser.close();
const unique = [...new Set(problems)];
console.log(`${engine}: ${checks} page × width checks, ${unique.length} problems`);
unique.slice(0, 40).forEach((p) => console.log(`  ✗ ${p}`));
for (const [id, v] of a11y) console.log(`  a11y ${v.impact} ${id}: ${v.nodes} nodes on ${v.where.size} views, e.g. ${[...v.where][0]} ${v.sample} — ${v.why}`);
process.exit(unique.length ? 1 : 0);
