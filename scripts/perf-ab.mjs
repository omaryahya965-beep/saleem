// PERF: two builds side by side on the same machine at the same time: the same steps, alternating, many times, so a busy
// computer slows both alike. Needs scripts/perf-latency-proxy.mjs and both builds served (scripts/qa-serve-dist.mjs).
//   node scripts/perf-ab.mjs http://localhost:3301 http://localhost:3302 [rounds=12]
import { chromium } from "@playwright/test";

const [a, b, n = "12"] = process.argv.slice(2);
if (![a, b].every((u) => /^http:\/\/(localhost|127\.0\.0\.1):/.test(u ?? ""))) throw new Error("local builds only");
const browser = await chromium.launch();
/** Milliseconds from the start of `act` until <main> has its content and stops changing for 250 ms. */
async function timed(page, act, need) {
  const t = Date.now();
  await act();
  await page.waitForFunction((s) => document.querySelector(s) && !document.querySelector("main .animate-pulse, main [class*=skeleton-pulse], main [aria-busy=true]"), need, { polling: 16 });
  return (await page.evaluate(() => new Promise((r) => {
    let last = Date.now();
    const o = new MutationObserver(() => (last = Date.now()));
    o.observe(document.querySelector("main"), { childList: true, subtree: true, characterData: true });
    const id = setInterval(() => Date.now() - last > 250 && (clearInterval(id), o.disconnect(), r(last)), 10);
  }))) - t;
}
async function open(base) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true, locale: "ar-SA" })).newPage();
  await page.goto(`${base}/login`);
  await page.getByTestId("demo-open").click();
  if (!(await page.getByTestId("demo-enter-owner").isVisible())) await page.getByTestId("demo-advanced-toggle").click();
  await page.getByTestId("demo-enter-owner").click();
  await page.getByTestId("role-home").waitFor();
  await page.waitForTimeout(4000);
  const T = {};
  const add = (k, v) => (T[k] ??= []).push(v);
  const go = (k) => page.locator(`[data-testid=app-sidebar] [data-testid=nav-${k}]`).first().click();
  return {
    T,
    async round() {
      add("reload: dashboard", await timed(page, () => page.goto(`${base}/dashboard`, { waitUntil: "commit" }), "[data-testid=role-home]"));
      await page.waitForTimeout(1200);
      add("revisit: list", await timed(page, () => go("promotions"), "main a[href^='/promotions/']"));
      await page.waitForTimeout(600);
      add("open an ad", await timed(page, () => page.locator("main a[href^='/promotions/']").first().click(), "main [data-testid=analysis-status]"));
      add("reload: ad", await timed(page, () => page.reload({ waitUntil: "commit" }), "main [data-testid=analysis-status]"));
      await page.waitForTimeout(600);
      add("revisit: dashboard", await timed(page, () => go("dashboard"), "[data-testid=role-home]"));
    },
  };
}
const A = await open(a);
const B = await open(b);
for (let i = 0; i < Number(n); i++) for (const x of i % 2 ? [B, A] : [A, B]) await x.round();
const med = (xs) => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)];
console.table(Object.fromEntries(Object.keys(A.T).map((k) => {
  const d = A.T[k].map((x, i) => B.T[k][i] - x);
  return [k, { A: med(A.T[k]), B: med(B.T[k]), "B-A (median of pairs)": med(d), "B slower in": `${d.filter((x) => x > 0).length}/${d.length}` }];
})));
await browser.close();
