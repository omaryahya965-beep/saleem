// QA round 3: the confirmed problems, seen in a real browser on a production build and the ISOLATED stack.
//   node scripts/isolated-stack.mjs run -- node scripts/qa-round3.mjs http://127.0.0.1:4183 [--shots=<dir>] [--only=<name>]
// Checks: the sample video costs nothing before it is played and the timeline still jumps in it; an unchecked sample ad
// says so; one main heading on every page and notice; the demo choice fits a 320 px phone in both languages; the
// compliance log and the individual's list ask for nothing twice; «overdue» is the same number everywhere.
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const api = process.env.SUPABASE_LOCAL_URL ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(api)) throw new Error("isolated stack only: node scripts/isolated-stack.mjs run -- …");
const base = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:4183";
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
const shots = process.argv.find((a) => a.startsWith("--shots="))?.slice(8);
const db = createClient(api, process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const browser = await chromium.launch();
let failed = 0;
async function test(name, run, options = {}) {
  if (only && !name.includes(only)) return;
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "ar-SA", ignoreHTTPSErrors: true, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  try {
    const detail = await run(page, context);
    if (errors.length) throw new Error(`page errors: ${errors.join(" | ")}`);
    console.log(`✓ ${name}: ${detail}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${name}: ${e.message.split("\n").slice(0, 3).join(" ")}`);
  }
  await context.close();
}
const expect = (ok, what) => {
  if (!ok) throw new Error(what);
};
async function enter(page, persona) {
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  await page.getByTestId(persona === "individual" ? "demo-audience-individual" : "demo-open").click();
  if (!(await page.getByTestId(`demo-enter-${persona}`).isVisible())) await page.getByTestId("demo-advanced-toggle").click();
  await page.getByTestId(`demo-enter-${persona}`).click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await page.locator("main h1").first().waitFor();
}
/** The page is there and quiet: how many main headings can be seen? */
async function headings(page, url) {
  await page.goto(base + url);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  await page.locator("h1").first().waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  return page.locator("h1").evaluateAll((hs) => hs.filter((h) => h.checkVisibility()).length);
}

await test("sample-video", async (page) => {
  let bytes = 0;
  page.on("requestfinished", async (r) => {
    if (/\.mp4/.test(r.url())) bytes += (await r.sizes().catch(() => null))?.responseBodySize ?? 0;
  });
  await page.goto(`${base}/sample`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  const video = page.locator("video").first();
  await video.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  expect(bytes === 0, `${bytes} bytes of video before anybody played it`);
  expect(await video.evaluate((v) => Boolean(v.poster) && v.getBoundingClientRect().height > 100), "no poster");
  // A transcript line jumps to its time although nothing about the file is known yet.
  const line = page.locator("ol button").filter({ has: page.locator(".tabular") }).last();
  const at = (await line.innerText()).match(/(\d+):(\d+)/);
  await line.click();
  await page.waitForFunction(() => document.querySelector("video").currentTime > 0.5 && !document.querySelector("video").paused, null, { timeout: 8000 });
  const now = await video.evaluate((v) => v.currentTime);
  const want = Number(at[1]) * 60 + Number(at[2]);
  expect(now >= want - 0.5 && now < want + 6, `jumped to ${now} s, wanted ${want} s`);
  return `0 bytes before playing; a transcript line jumps to ${want} s and plays (${now.toFixed(1)} s)`;
});
await test("unchecked-sample-says-so", async (page) => {
  await enter(page, "individual");
  await page.goto(`${base}/promotions`);
  await page.locator("main a[href^='/promotions/']").first().click();
  await page.getByTestId("not-started").waitFor({ timeout: 12000 });
  const said = `${await page.getByTestId("analysis-status").innerText()} / ${await page.locator("#personal-ad-title").innerText()}`.replace(/\s+/g, " ");
  expect(/لم يبدأ/.test(said) && /لم يُفحص/.test(said) && !/يُفحص إعلانك الآن|في الانتظار/.test(said), said);
  return said;
});
await test("one-main-heading", async (page) => {
  const bad = [];
  const see = async (who, urls) => {
    for (const u of urls) {
      const n = await headings(page, u);
      if (n !== 1) bad.push(`${who} ${u}: ${n}`);
    }
    return urls.length;
  };
  let n = await see("visitor", ["/no-such-page", "/share/none", "/partner/none", "/verify/none", "/styleguide", "/rules/NO-SUCH-RULE"]);
  await enter(page, "viewer");
  n += await see("viewer", ["/archive", "/products", "/claims", "/audit", "/company-rules", "/features", "/admin/metrics", "/admin/rules", "/admin/eval", "/admin/calibration", "/promotions/00000000-0000-0000-0000-000000000000", "/checks/00000000-0000-0000-0000-000000000000/log"]);
  await page.evaluate(() => localStorage.clear());
  await enter(page, "external_reviewer");
  n += await see("external_reviewer", ["/dashboard", "/queue", "/new", "/studio", "/ask", "/billing", "/archive"]);
  expect(!bad.length, bad.join("; "));
  return `${n} pages and notices, exactly one each`;
});
for (const lang of ["ar", "en"])
  await test(`login-320-${lang}`, async (page) => {
    await page.addInitScript((l) => localStorage.setItem("saleem-lang", l), lang);
    await page.goto(`${base}/login`);
    await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
    await page.waitForTimeout(500);
    const got = await page.evaluate(() => document.documentElement.lang);
    expect(got === lang, `language ${got}`);
    const out = await page.evaluate(() =>
      ["demo-audience-individual", "demo-open"].flatMap((id) => {
        const box = document.querySelector(`[data-testid=${id}]`);
        const b = box.getBoundingClientRect();
        return [...box.querySelectorAll("span")].filter((s) => {
          const r = document.createRange();
          r.selectNodeContents(s);
          const t = r.getBoundingClientRect();
          return t.width && (t.left < b.left - 0.5 || t.right > b.right + 0.5 || s.scrollWidth > s.clientWidth + 1 && getComputedStyle(s).display === "block");
        }).map((s) => `${id}: ${s.textContent}`);
      }));
    if (shots) await page.getByTestId("demo-roles").screenshot({ path: `${shots}/login-320-${lang}.png` });
    expect(!out.length, `text outside its box: ${out.join("; ")}`);
    return "both choices keep their text inside";
  }, { viewport: { width: 320, height: 700 } });
await test("no-request-twice", async (page) => {
  const seen = [];
  page.on("request", (r) => r.method() === "GET" && /\/rest\/v1\//.test(r.url()) && seen.push(r.url().replace(/.*\/rest\/v1\//, "")));
  const twice = () => seen.filter((u, i) => seen.indexOf(u) !== i).map((u) => u.slice(0, 80));
  await enter(page, "individual");
  await page.waitForTimeout(3000);
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("about:blank");
  seen.length = 0;
  await page.goto(`${base}/promotions`);
  await page.locator("main a[href^='/promotions/']").first().waitFor();
  await page.waitForTimeout(1200);
  const lists = seen.filter((u) => /^promotions\?/.test(u));
  expect(lists.length === 1 && !twice().length, `${lists.length} lists; twice: ${twice().join(", ")}`);
  const { data } = await db.from("submissions").select("id").eq("status", "done").eq("is_demo", true).limit(1).single();
  await page.goto("about:blank");
  seen.length = 0;
  await page.goto(`${base}/checks/${data.id}/log`);
  await page.locator("main h1").first().waitFor();
  await page.waitForTimeout(1200);
  expect(!twice().length, `log asks twice: ${twice().join(", ")}`);
  return "the individual's list once, the compliance log nothing twice";
});
await test("overdue-is-one-number", async (page) => {
  // An open review without a deadline that has waited two weeks: only the review period makes it overdue.
  await enter(page, "owner");
  const { data: ads } = await db.from("promotions").select("id, org_id, submitted_at, deadline_at, review_status").not("org_id", "is", null).eq("is_demo", false).in("review_status", ["pending_review", "in_review", "draft"]);
  const ad = ads?.find((a) => a.review_status !== "draft") ?? ads?.[0];
  expect(ad, "no company advertisement to prepare");
  const { error } = await db.from("promotions").update({ review_status: "in_review", submitted_at: new Date(Date.now() - 14 * 86400_000).toISOString(), deadline_at: null }).eq("id", ad.id);
  expect(!error, `setup: ${error?.message}`);
  try {
    await page.goto(`${base}/dashboard`);
    const tile = Number(await page.getByTestId("agenda-filter-overdue").locator("span").first().innerText());
    const overview = await page.evaluate(async ([url, org]) => {
      const t = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k)))).access_token;
      return (await (await fetch(`${url}/rest/v1/rpc/workspace_overview`, { method: "POST", headers: { apikey: t, authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify({ _org: org }) })).json()).overdue;
    }, [api, ad.org_id]).catch(() => null);
    await page.goto(`${base}/queue`);
    await page.getByRole("tab").filter({ hasText: "الكل" }).first().click();
    await page.locator("main a[href^='/promotions/']").first().waitFor();
    const queue = await page.locator("main").getByText("متأخر", { exact: true }).count();
    await page.goto(`${base}/promotions/${ad.id}`);
    await page.getByTestId("analysis-status").waitFor();
    const badge = await page.locator("main header").getByText("متأخر", { exact: true }).count();
    const detail = `home ${tile}, counter ${overview}, queue ${queue}, badge on the ad ${badge}`;
    expect(tile > 0 && tile === queue && (overview === null || overview === tile) && badge === 1, detail);
    return detail;
  } finally {
    await db.from("promotions").update({ review_status: ad.review_status, submitted_at: ad.submitted_at, deadline_at: ad.deadline_at }).eq("id", ad.id);
  }
});
await browser.close();
console.log(failed ? `ROUND 3: ${failed} FAILED` : "ROUND 3 OK");
process.exit(failed ? 1 : 0);
