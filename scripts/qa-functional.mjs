// QA: behaviour that unit tests cannot show, in a real browser against a production build on the ISOLATED stack (it
// writes: a product, a reviewer assignment). Checks: refused and empty sign-in, visitors entering the same demo role at
// the same moment, counters after an action in another screen, double submit, validation, back / forward / refresh,
// connection loss and recovery, unknown and foreign ids, sign-out (nothing of the previous user left, also with the back
// button), changing user in the same tab, a second tab, an expired session.
//   node scripts/isolated-stack.mjs run -- node scripts/qa-functional.mjs http://127.0.0.1:4183 [--only=a,b]
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

const api = process.env.SUPABASE_LOCAL_URL ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(api)) throw new Error("isolated stack only: node scripts/isolated-stack.mjs run -- …");
const base = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:4183";
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const db = createClient(api, process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ar = JSON.parse(readFileSync("frontend/src/i18n/ar.json", "utf8"));
const ORG = "بنك سليم التجريبي";
const browser = await chromium.launch();
const results = [];
const expect = (ok, what) => {
  if (!ok) throw new Error(what);
};
async function test(name, run) {
  if (only && !only.includes(name)) return;
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "ar-SA", ignoreHTTPSErrors: true });
  const errors = [];
  context.on("weberror", (e) => errors.push(e.error().message.slice(0, 160)));
  try {
    const detail = await run(context);
    expect(!errors.length, `page errors: ${errors.join(" | ")}`);
    results.push(true);
    console.log(`✓ ${name}: ${detail}`);
  } catch (e) {
    results.push(false);
    console.log(`✗ ${name}: ${e.message.split("\n").slice(0, 3).join(" ")}`);
  }
  await context.close();
}
async function enter(page, persona) {
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  if (persona === "individual") await page.getByTestId("demo-audience-individual").click();
  else {
    await page.getByTestId("demo-open").click();
    const role = page.getByTestId(`demo-enter-${persona}`);
    if (!(await role.isVisible())) await page.getByTestId("demo-advanced-toggle").click();
  }
  await page.getByTestId(`demo-enter-${persona}`).click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await page.locator("main h1").first().waitFor();
}
const nav = (page, key) => page.locator(`[data-testid=app-sidebar] [data-testid=nav-${key}]`).first();
const signOut = async (page) => {
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitem", { name: ar.nav.signOut }).click();
  await page.waitForURL((u) => u.pathname === "/");
};
const stored = (page) => page.evaluate(() => sessionStorage.getItem("saleem.cache"));

await test("sign-in-refused", async (c) => {
  const page = await c.newPage();
  await page.goto(`${base}/login`);
  await page.locator("html[data-app-ready]").waitFor({ state: "attached" });
  const form = page.getByTestId("signin-form");
  if (!(await form.isVisible())) await page.getByRole("button", { name: /البريد|حساب/ }).first().click().catch(() => {});
  await form.locator("button[type=submit]").click();
  await page.waitForTimeout(500);
  expect(new URL(page.url()).pathname === "/login", "an empty form left the page");
  await form.locator("input[type=email]").fill("nobody@example.test");
  await form.locator("input[type=password]").fill("wrong-password");
  await form.locator("button[type=submit]").click();
  const alert = page.getByRole("alert").filter({ hasText: /\S/ }).first();
  await alert.waitFor({ timeout: 10000 });
  return `empty form stays, wrong password says «${(await alert.innerText()).slice(0, 60)}»`;
});

await test("five-visitors-same-role", async (c) => {
  const pages = await Promise.all(Array.from({ length: 5 }, async () => (await browser.newContext()).newPage()));
  await Promise.all(pages.map(async (p) => {
    await p.goto(`${base}/login?demo=organization`);
    await p.getByTestId("demo-enter-reviewer").waitFor();
    await p.waitForLoadState("networkidle");
  }));
  const t = Date.now();
  const ok = await Promise.all(pages.map(async (p) => {
    await p.getByTestId("demo-enter-reviewer").click();
    return p.waitForURL("**/dashboard", { timeout: 25000 }).then(() => true, () => false);
  }));
  await Promise.all(pages.map((p) => p.context().close()));
  expect(ok.every(Boolean), `${ok.filter(Boolean).length} of 5 got in`);
  return `5 of 5 got in within ${((Date.now() - t) / 1000).toFixed(1)} s`;
});

await test("counters-follow-actions", async (c) => {
  const { data: ad } = await db.from("promotions").select("id, assigned_reviewer_id").eq("review_status", "pending_review").is("assigned_reviewer_id", null).not("org_id", "is", null).limit(1).single();
  expect(ad, "no unassigned advertisement in the test data");
  const page = await c.newPage();
  await enter(page, "owner");
  const badge = async () => Number((await nav(page, "queue").innerText()).match(/\d+/)?.[0] ?? 0);
  await page.waitForFunction(() => /\d/.test(document.querySelector("[data-testid=app-sidebar] [data-testid=nav-queue]")?.textContent ?? ""), null, { timeout: 10000 });
  const before = await badge();
  await nav(page, "queue").click();
  await page.getByTestId("queue-card").first().waitFor();
  await page.goto(`${base}/promotions/${ad.id}?tab=review`);
  const select = page.getByRole("combobox", { name: ar.review.assignee }).first();
  await select.waitFor({ timeout: 15000 });
  await select.selectOption({ index: 1 });
  await page.getByText(ar.review.assignedToast).waitFor();
  await page.waitForFunction((n) => Number(document.querySelector("[data-testid=app-sidebar] [data-testid=nav-queue]")?.textContent?.match(/\d+/)?.[0] ?? 0) < n, before, { timeout: 5000 });
  const after = await badge();
  await db.from("promotions").update({ assigned_reviewer_id: null, review_status: "pending_review" }).eq("id", ad.id);
  return `sidebar badge ${before} → ${after} without a reload`;
});

await test("double-submit-and-validation", async (c) => {
  const page = await c.newPage();
  await enter(page, "owner");
  await nav(page, "products").click();
  await page.getByRole("button", { name: ar.products.add ?? /إضافة منتج|منتج جديد/ }).first().click();
  const form = page.locator("#product-form");
  const save = page.locator("button[form=product-form][type=submit]");
  await save.click();
  await form.getByRole("alert").first().waitFor({ timeout: 5000 });
  const name = `منتج QA ${Date.now()}`;
  await form.getByLabel(ar.products.nameAr).fill(name);
  await save.dblclick().catch(() => {});
  await page.waitForTimeout(2500);
  const { count } = await db.from("products").select("id", { count: "exact", head: true }).eq("name_ar", name);
  const still = await form.isVisible().catch(() => false);
  await db.from("products").delete().eq("name_ar", name);
  expect(count === 1, `${count} rows were created${still ? " (form still open)" : ""}`);
  return "empty name refused with a message; a double click creates one product";
});

await test("stale-settings-are-not-written-back", async (c) => {
  const { data: org } = await db.from("organizations").select("id").eq("name", ORG).single();
  const { data: before } = await db.from("org_settings").select("features").eq("org_id", org.id).single();
  const page = await c.newPage();
  await enter(page, "owner");
  await page.goto(`${base}/features`);
  const toggle = page.getByTestId("feature-flags").getByRole("switch").first();
  await toggle.waitFor();
  await page.waitForLoadState("networkidle");
  try {
    // Another admin changes the same settings while this page is open.
    await db.from("org_settings").update({ features: { ...before.features, qa_other_admin: true } }).eq("org_id", org.id);
    await toggle.click();
    await page.getByText(ar.flags.saved).waitFor();
    const { data: after } = await db.from("org_settings").select("features").eq("org_id", org.id).single();
    expect(after.features.qa_other_admin === true, "the other admin's change was overwritten");
  } finally {
    await db.from("org_settings").update({ features: before.features }).eq("org_id", org.id);
  }
  return "a switch keeps what another admin saved in the meantime";
});

await test("edit-form-starts-from-current-values", async (c) => {
  const { data: org } = await db.from("organizations").select("id").eq("name", ORG).single();
  const { data: ad } = await db.from("promotions").select("id, title").eq("org_id", org.id).eq("review_status", "draft").limit(1).single();
  const page = await c.newPage();
  await enter(page, "owner");
  const user = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k)))).user.id);
  // Only a notification that arrives after the page's first read counts as new.
  const firstRead = page.waitForResponse((r) => r.url().includes("/rest/v1/notifications") && r.request().method() === "GET");
  await page.goto(`${base}/promotions/${ad.id}`);
  await page.getByRole("tab", { name: ar.ws.tab.info }).click();
  await firstRead;
  await page.getByRole("button", { name: ar.promo.editContext }).waitFor();
  const title = `عنوان زميل ${Date.now()}`;
  let note;
  try {
    // A colleague edits the advertisement; the notification refreshes the open page.
    await db.from("promotions").update({ title }).eq("id", ad.id);
    const added = await db.from("notifications").insert({ user_id: user, kind: "review_submitted", payload: { promotion_id: ad.id, title } }).select("id").single();
    expect(added.data, `fixture: ${added.error?.message}`);
    note = added.data.id;
    await page.locator("main h1", { hasText: title }).waitFor({ timeout: 30000 });
    await page.getByRole("button", { name: ar.promo.editContext }).click();
    const value = await page.getByLabel(ar.promo.fieldTitle).first().inputValue();
    expect(value === title, `the form holds the old title «${value}»`);
  } finally {
    await db.from("promotions").update({ title: ad.title }).eq("id", ad.id);
    if (note) await db.from("notifications").delete().eq("id", note);
  }
  return "the form opens with the colleague's title";
});

await test("back-forward-refresh", async (c) => {
  const page = await c.newPage();
  await enter(page, "owner");
  await nav(page, "promotions").click();
  await page.waitForURL("**/promotions");
  await nav(page, "rules").click();
  await page.waitForURL("**/rules");
  await page.goBack();
  await page.waitForURL("**/promotions");
  await page.locator("main a[href*='/promotions/']").first().waitFor();
  await page.goForward();
  await page.waitForURL("**/rules");
  await page.reload();
  await page.locator("main h1").first().waitFor();
  expect(new URL(page.url()).pathname === "/rules", "the refresh left the page");
  return "back, forward and refresh keep the right page";
});

await test("connection-loss", async (c) => {
  const page = await c.newPage();
  await enter(page, "owner");
  await page.waitForTimeout(2500);
  await c.setOffline(true);
  await nav(page, "audit").click();
  await page.waitForTimeout(6000);
  const text = await page.locator("body").innerText();
  expect(await nav(page, "dashboard").isVisible(), `the app is gone while offline: ${text.slice(0, 80)}`);
  await c.setOffline(false);
  const retry = page.getByRole("button", { name: ar.common.retry }).first();
  if (await retry.isVisible().catch(() => false)) await retry.click();
  else if (!/\/audit/.test(page.url())) await nav(page, "audit").click();
  await page.getByTestId("audit-list").waitFor({ timeout: 15000 });
  return "the shell stays, and the page loads once the connection is back";
});

await test("unknown-and-foreign-ids", async (c) => {
  const { data: foreign } = await db.from("promotions").select("id").is("org_id", null).eq("is_demo", false).limit(1).maybeSingle();
  const page = await c.newPage();
  await enter(page, "owner");
  const seen = [];
  for (const id of ["not-an-id", "00000000-0000-4000-8000-000000000000", foreign?.id].filter(Boolean)) {
    await page.goto(`${base}/promotions/${id}`);
    await page.waitForFunction(() => document.querySelector("main")?.innerText.trim().length > 10 && !document.querySelector('main [class*="skeleton-pulse"]'), null, { timeout: 15000 });
    const text = await page.locator("main").innerText();
    expect(/غير موجود|تعذّر|لا يمكن|غير متاح|لا تملك/.test(text), `${id}: ${text.slice(0, 80)}`);
    seen.push(text.split("\n")[0]);
  }
  return [...new Set(seen)].join(" | ");
});

await test("sign-out-and-change-user", async (c) => {
  const page = await c.newPage();
  await enter(page, "owner");
  await nav(page, "promotions").click();
  await page.locator("main a[href*='/promotions/']").first().waitFor();
  await page.waitForFunction(() => sessionStorage.getItem("saleem.cache"), null, { timeout: 5000 });
  const owner = JSON.parse(await stored(page)).user;
  await signOut(page);
  await page.waitForTimeout(1500);
  expect((await stored(page)) === null, "cached data is left after the sign-out");
  await page.goBack().catch(() => {});
  await page.waitForTimeout(2500);
  expect(!(await page.locator("body").innerText()).includes(ORG), "the back button shows the organisation again");
  await enter(page, "individual");
  await page.waitForTimeout(3500);
  const text = await page.locator("body").innerText();
  expect(!text.includes(ORG), "the new user sees the previous organisation");
  const next = JSON.parse((await stored(page)) ?? "{}");
  expect(next.user && next.user !== owner && !JSON.stringify(next).includes(ORG), "the saved cache mixes users");
  return "no data of the previous user in memory, storage or behind the back button";
});

await test("second-tab", async (c) => {
  const a = await c.newPage();
  await enter(a, "owner");
  const b = await c.newPage();
  await b.goto(`${base}/promotions`);
  await b.locator("main a[href*='/promotions/']").first().waitFor();
  await signOut(a);
  await b.waitForTimeout(2500);
  const text = await b.locator("body").innerText();
  expect(!text.includes(ORG), "the second tab still shows the organisation after the sign-out");
  return `the second tab drops the data (${new URL(b.url()).pathname})`;
});

await test("expired-session", async (c) => {
  const page = await c.newPage();
  await enter(page, "owner");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
    const s = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...s, access_token: s.access_token.slice(0, -8) + "xxxxxxxx", refresh_token: "expired", expires_at: 1, expires_in: 0 }));
  });
  await page.goto(`${base}/dashboard`);
  await page.waitForURL(/\/login|\/$/, { timeout: 20000 });
  expect(!(await page.locator("body").innerText()).includes(ORG), "organisation data shown without a session");
  return `sent to ${new URL(page.url()).pathname}`;
});

await browser.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} functional checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
