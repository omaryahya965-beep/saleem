// QA: the FINAL ACTIONS of the company features, in a real browser against a production build on the ISOLATED stack.
// Every journey makes its own data (titles end with a timestamp), does the action under test in the UI, and checks the
// result on screen, in the database and, where it matters, from the other account. A journey also fails on a page error,
// a console error or an API answer >= 400 that it did not announce with `allow()`.
//   node scripts/isolated-stack.mjs run -- node scripts/qa-journeys-company.mjs http://127.0.0.1:4184 [--only=a,b]
// Ads used as a starting point are written with the service key («seeded»: version done, one empty analysis run); the
// journeys review-start and campaigns run the real analyze function (deterministic test provider). Local accounts end in
// @qa-company.test; at the end they lose their roles and are deleted where their history allows it, and organisation
// switches are put back.
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "node:fs";

const api = (process.env.SUPABASE_LOCAL_URL ?? "").replace(/\/$/, "");
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d$/.test(api)) throw new Error("isolated stack only: node scripts/isolated-stack.mjs run -- …");
const base = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "http://127.0.0.1:4184";
if (!/^https?:\/\/(127\.0\.0\.1|localhost):/.test(base)) throw new Error("local builds only");
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const MAILPIT = "http://127.0.0.1:54424";
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const db = createClient(api, process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY, noSession);

// ---- dictionary, helpers -----------------------------------------------------------------------------------------
const merge = (a, b) => {
  for (const k in b) a[k] = b[k] && typeof b[k] === "object" ? merge(a[k] ?? {}, b[k]) : b[k];
  return a;
};
const read = (f) => JSON.parse(readFileSync(`frontend/src/i18n/${f}`, "utf8"));
const L = readdirSync("frontend/src/i18n/modules").filter((f) => f.endsWith(".ar.json")).reduce((a, f) => merge(a, read(`modules/${f}`)), read("ar.json"));
const TS = Date.now().toString(36);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const expect = (ok, what) => {
  if (!ok) throw new Error(what);
};
async function until(fn, what, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(300);
  }
  throw new Error(`timed out: ${what}`);
}
/** Service-key query that must succeed. */
const q = async (p) => {
  const { data, error } = await p;
  if (error) throw new Error(`db: ${error.message}`);
  return data;
};
const browser = await chromium.launch();
const results = [];
let problems = [];
let allowed = [];
const allow = (...res) => allowed.push(...res);
const defects = []; // product findings a journey can go on after
const defect = (what) => {
  defects.push(what);
  console.log(`   ! ${what}`);
};

const org = await q(db.from("organizations").select("id, name").eq("name", "بنك سليم التجريبي").single());
const demoIds = Object.fromEntries((await q(db.from("org_members").select("user_id, email").eq("org_id", org.id))).map((m) => [m.email, m.user_id]));
const ID = {
  owner: demoIds["owner@demo.saleem.app"],
  admin: demoIds["orgadmin@demo.saleem.app"],
  reviewer: demoIds["reviewer@demo.saleem.app"],
  legal: demoIds["legal@demo.saleem.app"],
  creator: demoIds["marketer@demo.saleem.app"],
};

async function test(name, run) {
  if (only && !only.includes(name)) return;
  problems = [];
  allowed = [];
  const t = Date.now();
  try {
    const detail = await run();
    const bad = [...new Set(problems)].filter((p) => !allowed.some((re) => re.test(p)));
    expect(!bad.length, `errors behind the screen: ${bad.slice(0, 4).join(" | ")}`);
    results.push([name, true]);
    console.log(`✓ ${name} (${Math.round((Date.now() - t) / 1000)} s): ${detail}`);
  } catch (e) {
    results.push([name, false]);
    console.log(`✗ ${name} (${Math.round((Date.now() - t) / 1000)} s): ${e.message.split("\n").slice(0, 4).join(" ")}\n   at ${/qa-journeys-company\.mjs:\d+/.exec(e.stack?.split("\n").filter((l) => /qa-journeys/.test(l)).slice(-1)[0] ?? "")?.[0] ?? "?"} ${problems.slice(0, 4).join(" | ")}`);
    for (const [k, p] of pages) {
      const text = await p.locator("body").innerText().catch(() => "");
      if (process.env.QA_DEBUG) console.log(`   [${k}] ${p.url()} ${text.replace(/\s+/g, " ").slice(0, 700)}`);
    }
  }
}

const pages = new Map();
async function newPage(key) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "ar-SA", ignoreHTTPSErrors: true, permissions: ["clipboard-read", "clipboard-write"] });
  context.on("weberror", (e) => problems.push(`[${key}] page error: ${e.error().message.slice(0, 160)}`));
  context.setDefaultTimeout(12000);
  const page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && problems.push(`[${key}] console: ${m.text().slice(0, 200)}`));
  page.on("response", (r) => r.status() >= 400 && problems.push(`[${key}] HTTP ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`));
  page.on("dialog", (d) => void d.accept(page.answer ?? undefined).catch(() => {}));
  pages.set(key, page);
  return page;
}
const ready = (page) => page.locator("html[data-app-ready]").waitFor({ state: "attached" });
async function open(page, path) {
  await page.goto(`${base}${path}`);
  await ready(page);
}
/** A demo role, signed in through the demo buttons; one page per role for the whole run. */
async function as(persona) {
  if (pages.has(persona)) return pages.get(persona);
  const page = await newPage(persona);
  await open(page, "/login");
  await page.getByTestId("demo-open").click();
  const role = page.getByTestId(`demo-enter-${persona}`);
  if (!(await role.isVisible())) await page.getByTestId("demo-advanced-toggle").click();
  await role.click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await page.locator("main h1").first().waitFor();
  return page;
}
const localUsers = [];
/** A new local account (not a demo one); `role` joins it to the organisation directly. */
async function localUser(label, { role, orgId = org.id } = {}) {
  const email = `${label}-${TS}@qa-company.test`;
  const password = `Qa-${TS}-${label}-9!`;
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: `QA ${label}` } });
  if (error) throw error;
  localUsers.push(data.user.id);
  if (role) await q(db.from("org_members").insert({ org_id: orgId, user_id: data.user.id, role, email, display_name: `QA ${label}` }));
  return { id: data.user.id, email, password, label };
}
async function fillSignIn(page, u) {
  const form = page.getByTestId("signin-form");
  await page.getByTestId("demo-open").or(form).first().waitFor();
  if (!(await form.isVisible())) await page.getByRole("button", { name: /البريد|حساب/ }).first().click();
  await form.locator("input[type=email]").fill(u.email);
  await form.locator("input[type=password]").fill(u.password);
  await form.locator("button[type=submit]").click();
}
async function signIn(u) {
  const page = await newPage(u.label);
  await open(page, "/login");
  await fillSignIn(page, u);
  await page.waitForURL((x) => x.pathname !== "/login", { timeout: 30000 });
  return page;
}
/** Calls an RPC as the user of that page: preparation or a second opinion, never the action under test. */
async function rpc(page, fn, args) {
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k)))).access_token);
  const c = createClient(api, process.env.SUPABASE_LOCAL_ANON_KEY, { ...noSession, global: { headers: { Authorization: `Bearer ${token}` } } });
  return q(c.rpc(fn, args));
}
const ad = (id, cols = "review_status") => q(db.from("promotions").select(cols).eq("id", id).single());
const status = (id, want, ms) => until(async () => (await ad(id)).review_status === want, `status «${want}» in the database`, ms);
const chip = (page, s) => page.getByTestId("review-status").getByText(L.promo.reviewStatus[s], { exact: true }).waitFor({ timeout: 12000 });
const btn = (scope, name) => scope.getByRole("button", { name, exact: true });
const toast = (page, text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 12000 });

/** An advertisement of the demo creator with one finished version (service key). */
async function seedAd(title, set = {}, { versions = 1, owner = ID.creator, orgId = org.id } = {}) {
  const p = await q(db.from("promotions").insert({ org_id: orgId, owner_id: owner, title, channels: ["snapchat"], communication_type: "general_commercial", is_paid: true }).select("id").single());
  for (let i = 0; i < versions; i++) await seedVersion(p.id, title, owner, orgId);
  if (Object.keys(set).length) await q(db.from("promotions").update(set).eq("id", p.id));
  return p.id;
}
async function seedVersion(pid, title, owner = ID.creator, orgId = org.id) {
  const s = await q(db.from("submissions").insert({ user_id: owner, org_id: orgId, promotion_id: pid, kind: "text", platform: "snapchat", product_category: "other", text_content: "إعلان مدفوع: قهوة المؤسسة متوفرة الآن في فروعنا.", title, is_paid_ad: true }).select("id").single());
  const rb = await q(db.from("rulebook_versions").select("id, version_label").eq("is_active", true).single());
  await q(db.from("analysis_runs").insert({ submission_id: s.id, status: "done", finished_at: new Date().toISOString(), rulebook_version_id: rb.id, rulebook_version: rb.version_label, coverage: { status: "complete", items: [], packs: [] } }));
  await q(db.from("submissions").update({ status: "done", overall_status: "ready", progress: 100, analyzed_at: new Date().toISOString() }).eq("id", s.id));
  return s.id;
}
/** The bell: opens it and returns the text of the notification that names `title` (or matches `re`). */
async function bell(page, title, { reload = true, not = null } = {}) {
  if (reload) await open(page, "/dashboard");
  const trigger = page.getByRole("button", { name: new RegExp(`^${L.notifications.title}`) }).first();
  await trigger.waitFor();
  await sleep(1200);
  await trigger.click();
  const menu = page.getByRole("menu");
  await menu.waitFor();
  const texts = (await menu.getByRole("menuitem").allInnerTexts()).map((x) => x.split("\n")[0]);
  await page.keyboard.press("Escape");
  return { hit: texts.find((x) => x.includes(title) && !(not && x.includes(not))) ?? null, texts };
}
/** What the bell shows when no line names the advertisement: how many lines are the generic text. */
const vague = (n) => `${n.texts.filter((x) => x === L.notifications.generic).length} × «${L.notifications.generic}»`;
const lastNote = (user, kind) => q(db.from("notifications").select("kind, payload, created_at").eq("user_id", user).eq("kind", kind).order("created_at", { ascending: false }).limit(1).maybeSingle());

/** The wizard with a text advertisement, up to the page it opens after «ابدأ الفحص». Returns nothing; ids come from the URL / DB. */
async function newText(page, path, { text, title, channel = "snapchat" }) {
  await open(page, path);
  await page.getByRole("radio", { name: new RegExp(L.kinds.text) }).click();
  await page.getByLabel(L.newCheck.textLabel).fill(text);
  await page.locator("[data-testid=wizard-next]:visible").first().click();
  await page.getByTestId("promotion-context").waitFor();
  if (channel) {
    const box = page.getByTestId("promotion-context").getByRole("checkbox", { name: L.promo.channel[channel] });
    await box.waitFor({ timeout: 8000 });
    await box.check();
  }
  if (title) await page.getByLabel(L.newCheck.titleLabel).fill(title);
  await page.locator("[data-testid=wizard-next]:visible").first().click();
  await page.getByText(L.newCheck.consent).click();
  await page.locator("[data-testid=start-analysis]:visible").first().click();
  await page.waitForURL(/\/(checks|promotions)\/[0-9a-f-]{36}/, { timeout: 40000 });
}
const analysed = (pid) =>
  until(async () => {
    const p = await ad(pid, "current_version_id");
    const s = await q(db.from("submissions").select("status, error_message, version_no").eq("id", p.current_version_id).single());
    expect(s.status !== "failed", `the analysis failed: ${s.error_message}`);
    return s.status === "done" && s;
  }, "analysis done", 45000);
async function submitForReview(page, note) {
  await btn(page.getByTestId("review-actions"), L.review.submit).click();
  const dlg = page.getByRole("dialog");
  if (note) await dlg.getByLabel(L.review.note).fill(note);
  await dlg.getByRole("button", { name: L.review.submit }).click();
  await toast(page, L.review.submittedToast);
}
async function startReview(page) {
  await btn(page.getByTestId("review-actions"), L.review.openReview).click();
  await toast(page, L.review.openedToast);
  await chip(page, "in_review");
}
async function decide(page, kind, fill) {
  await btn(page.getByTestId("review-actions"), L.review.decide).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("radio", { name: new RegExp(`^${L.review.decision[kind]}`) }).first().click();
  if (fill) await fill(dlg);
  await btn(dlg, L.ws.decide.confirm).click();
  await toast(page, L.review.decidedToast);
}
const featuresBefore = (await q(db.from("org_settings").select("features").eq("org_id", org.id).single())).features;
/** Turns an organisation feature on through /features as the owner (a no-op when it is on) and opens its settings. */
async function feature(flag, { configure = false } = {}) {
  const page = await as("owner");
  await open(page, "/features");
  const card = page.getByTestId(`feature-${flag}`);
  const sw = card.getByRole("switch");
  await sw.waitFor();
  if ((await sw.getAttribute("aria-checked")) !== "true") {
    await sw.click();
    await toast(page, L.flags.saved);
    await until(async () => (await q(db.from("org_settings").select("features").eq("org_id", org.id).single())).features[flag] === true, `${flag} saved`);
  }
  if (configure) await btn(card, L.feat2.configure).click();
  return { page, card };
}
const restoreFeatures = () => q(db.from("org_settings").update({ features: featuresBefore }).eq("org_id", org.id));

// ---- 24 review workflow ------------------------------------------------------------------------------------------
await test("review-start", async () => {
  const title = `إعلان قهوة ${TS}`;
  const creator = await as("creator");
  await newText(creator, "/new", { title, text: "محتوى إعلاني مدفوع: قهوة المؤسسة متوفرة الآن في فروعنا." });
  const { id } = await until(() => q(db.from("promotions").select("id").eq("title", title).maybeSingle()), "the ad exists");
  await analysed(id);
  await open(creator, `/promotions/${id}`);
  await submitForReview(creator, "جاهز للمراجعة");
  await status(id, "pending_review");
  await chip(creator, "pending_review");
  expect((await creator.getByText(L.ws.header.uploadRevision).count()) === 0, "a new version can still be uploaded while the ad is under review");

  const owner = await as("owner");
  expect((await bell(owner, title)).hit, "the owner has no notification of the submission");
  await open(owner, "/queue");
  const card = owner.getByTestId("queue-card").filter({ hasText: title });
  await card.waitFor();
  const unassigned = async () => Number(await owner.getByTestId("count-unassigned").innerText());
  const before = await unassigned();
  await btn(card, L.queue2.assign).click();
  await card.getByRole("combobox").locator(`option[value="${ID.reviewer}"]`).waitFor({ state: "attached" });
  await card.getByRole("combobox").selectOption(ID.reviewer);
  await toast(owner, L.review.assignedToast);
  await until(async () => (await unassigned()) === before - 1, "the «unassigned» counter goes down by one");
  expect((await ad(id, "assigned_reviewer_id")).assigned_reviewer_id === ID.reviewer, "the reviewer was not saved");

  const reviewer = await as("reviewer");
  const n = await bell(reviewer, title);
  expect(n.hit === L.notif.review_assigned.replace("{title}", title), `the reviewer's notification says «${n.hit}»`);
  await open(reviewer, `/promotions/${id}`);
  await startReview(reviewer);
  await decide(reviewer, "request_changes", (dlg) => dlg.getByLabel(L.review.reasonOther).fill(`أضيفوا السعر ${TS}`));
  await status(id, "changes_requested");

  expect((await bell(creator, title, { not: "أُرسل" })).hit?.includes("طُلبت تعديلات"), "the creator has no notification of the requested changes");
  await open(creator, `/promotions/${id}`);
  await creator.getByTestId("decision-summary").getByText(`أضيفوا السعر ${TS}`).waitFor();
  await creator.getByRole("link", { name: L.ws.header.uploadRevision }).first().click();
  await creator.waitForURL(/\/new\?promotion=/);
  await newText(creator, `/new?promotion=${id}`, { text: "محتوى إعلاني مدفوع: قهوة المؤسسة بسعر 12 ريالاً شاملاً الضريبة في فروعنا.", channel: null });
  const v2 = await until(async () => {
    const s = await analysed(id);
    return s.version_no === 2 && s;
  }, "version 2 analysed", 45000);
  await open(creator, `/promotions/${id}`);
  await submitForReview(creator, "أضفنا السعر");
  await status(id, "pending_review");
  expect((await ad(id, "assigned_reviewer_id")).assigned_reviewer_id === ID.reviewer, "the resubmission lost its reviewer");
  await open(reviewer, "/queue");
  await reviewer.getByTestId("queue-card").filter({ hasText: title }).getByText(L.queue2.resubmitted).waitFor();
  await open(reviewer, `/promotions/${id}`);
  await startReview(reviewer);
  return `submitted → assigned from the queue (${before} → ${before - 1} unassigned) → changes requested → version ${v2.version_no} resubmitted to the same reviewer → in review`;
});

await test("review-conditional", async () => {
  const title = `إعلان بشرط ${TS}`;
  const id = await seedAd(title, { review_status: "in_review", assigned_reviewer_id: ID.reviewer, submitted_at: new Date().toISOString() });
  const reviewer = await as("reviewer");
  await open(reviewer, `/promotions/${id}`);
  await decide(reviewer, "conditional_approve", (dlg) => dlg.getByLabel(L.ws.decide.conditionDesc).fill(`أرفقوا موافقة المورد ${TS}`));
  await status(id, "conditionally_approved");
  await chip(reviewer, "conditionally_approved");

  const creator = await as("creator");
  expect((await bell(creator, title)).hit?.includes("اعتماد مشروط"), "the creator has no notification of the conditional approval");
  await open(creator, `/promotions/${id}`);
  const item = creator.getByTestId("condition");
  await item.getByLabel(L.ws.cond.note).fill("الموافقة مرفقة في الرابط");
  await item.getByLabel(new RegExp(L.ws.cond.links.slice(0, 12))).fill("https://example.com/approval.pdf");
  await btn(item, L.ws.cond.saveAnswer).click();
  await toast(creator, L.ws.cond.savedToast);
  await btn(creator.getByTestId("conditions-panel"), L.ws.cond.submitAll).click();
  await toast(creator, L.ws.cond.submittedToast);

  expect((await bell(reviewer, title)).hit === L.notif2.conditions_submitted.replace("{title}", title), "the reviewer is not told that the conditions were sent");
  await open(reviewer, `/promotions/${id}`);
  const rItem = reviewer.getByTestId("condition");
  await rItem.getByLabel(new RegExp(L.ws.cond.verifierNote)).fill("الرابط لا يفتح");
  await btn(rItem, L.ws.cond.moreEvidence).click();
  await toast(reviewer, L.ws.cond.verifiedToast);
  expect((await bell(creator, title, { not: "مشروط" })).hit?.includes("أُعيد شرط"), "the creator is not told that a condition came back");
  await open(creator, `/promotions/${id}`);
  await item.getByLabel(L.ws.cond.note).fill("أصلحنا الرابط");
  await btn(item, L.ws.cond.saveAnswer).click();
  await toast(creator, L.ws.cond.savedToast);
  await btn(creator.getByTestId("conditions-panel"), L.ws.cond.submitAll).click();
  await toast(creator, L.ws.cond.submittedToast);

  await open(reviewer, `/promotions/${id}`);
  expect(await btn(reviewer, L.ws.cond.finalize).isDisabled(), "the final approval is offered before the condition is verified");
  await btn(rItem, L.ws.cond.verify).click();
  await toast(reviewer, L.ws.cond.verifiedToast);
  await reviewer.getByText(L.ws.cond.allVerified).waitFor();
  await btn(reviewer, L.ws.cond.finalize).click();
  await toast(reviewer, L.ws.cond.finalizedToast);
  await status(id, "approved");

  expect((await bell(creator, title, { not: "شرط في" })).hit?.includes("الاعتماد النهائي"), "the creator is not told of the final approval");
  await open(creator, `/promotions/${id}`);
  await chip(creator, "approved");
  await creator.getByText(L.promo.lockedHint.replace("{status}", L.promo.reviewStatus.approved)).waitFor();
  await creator.getByRole("tab", { name: L.ws.tab.info }).click();
  await creator.getByText(L.ws.info.readOnlyNote).waitFor();
  expect((await btn(creator, L.promo.editContext).count()) === 0, "the approved ad can still be edited");
  await creator.getByRole("tab", { name: L.ws.tab.history }).click();
  await creator.getByTestId("history-item").first().waitFor();
  const history = await creator.getByTestId("history-item").count();
  await btn(creator, L.review.history.verify).click();
  await creator.getByText(L.review.history.valid).waitFor();
  const decisions = await q(db.from("review_decisions").select("decision, to_status").eq("promotion_id", id).order("created_at"));
  expect(decisions.map((d) => d.decision).join() === "conditional_approve,approve", `decisions: ${JSON.stringify(decisions)}`);
  return `condition written → answered → returned → answered again → verified → final approval; editing locked; ${history} history entries, seal valid`;
});

await test("review-reject", async () => {
  const title = `إعلان مرفوض ${TS}`;
  const id = await seedAd(title, { review_status: "pending_review", assigned_reviewer_id: ID.reviewer, submitted_at: new Date().toISOString() });
  const reviewer = await as("reviewer");
  await open(reviewer, `/promotions/${id}`);
  await startReview(reviewer);
  await decide(reviewer, "reject", (dlg) => dlg.getByRole("checkbox").first().check());
  await status(id, "rejected");
  const creator = await as("creator");
  expect((await bell(creator, title)).hit?.includes("رُفض"), "the creator has no notification of the rejection");
  await open(creator, `/promotions/${id}`);
  await creator.getByTestId("decision-summary").waitFor();
  await btn(creator.getByTestId("review-actions"), L.review.submit).click();
  const dlg = creator.getByRole("dialog");
  await dlg.getByTestId("preflight").waitFor();
  expect(await dlg.getByRole("button", { name: L.review.submit }).isDisabled(), "the rejected version can be sent again unchanged");
  return "rejected with a listed reason; the creator sees it, and the same version cannot be sent again";
});

await test("review-legal", async () => {
  const title = `إعلان للقانوني ${TS}`;
  const id = await seedAd(title, { review_status: "in_review", assigned_reviewer_id: ID.reviewer, submitted_at: new Date().toISOString() });
  const reviewer = await as("reviewer");
  await open(reviewer, `/promotions/${id}`);
  await btn(reviewer.getByTestId("review-actions"), L.review.escalate).click();
  const dlg = reviewer.getByRole("dialog");
  await dlg.getByLabel(L.review.legalMember).selectOption(ID.legal);
  await dlg.getByLabel(L.review.question).fill(`هل العبارة مسموحة؟ ${TS}`);
  await btn(dlg, L.review.escalate).click();
  await toast(reviewer, L.review.escalatedToast);
  await status(id, "escalated");
  const legal = await as("legal");
  expect((await bell(legal, title)).hit === L.notif.review_escalated.replace("{title}", title), "legal has no notification");
  await open(legal, "/queue");
  await legal.getByTestId("queue-card").filter({ hasText: title }).waitFor();
  await open(legal, `/promotions/${id}`);
  await btn(legal.getByTestId("review-actions"), L.review.respondEscalation).waitFor();
  await sleep(1500);
  const question = await legal.getByText(`هل العبارة مسموحة؟ ${TS}`).first().isVisible().catch(() => false);
  await btn(legal.getByTestId("review-actions"), L.review.respondEscalation).click();
  const inDialog = await legal.getByRole("dialog").getByText(`هل العبارة مسموحة؟ ${TS}`).first().isVisible().catch(() => false);
  await legal.getByRole("dialog").getByLabel(L.review.response).fill(`نعم مع ذكر المصدر ${TS}`);
  await btn(legal.getByRole("dialog"), L.common.confirm).click();
  await toast(legal, L.review.respondedToast);
  await status(id, "in_review");
  expect((await bell(reviewer, title)).hit === L.notif.review_legal_response.replace("{title}", title), "the reviewer is not told of the legal answer");
  await open(reviewer, `/promotions/${id}`);
  const answerOnPage = await reviewer.getByText(`نعم مع ذكر المصدر ${TS}`).first().isVisible().catch(() => false);
  await reviewer.getByRole("tab", { name: L.ws.tab.history }).click();
  await reviewer.getByTestId("history-item").first().waitFor();
  for (const item of await reviewer.getByTestId("history-item").locator("button[aria-expanded=false]").all()) await item.click().catch(() => {});
  for (const one of await reviewer.getByTestId("history-item").locator("button[aria-expanded=false]").all()) await one.click().catch(() => {});
  await reviewer.getByText(`نعم مع ذكر المصدر ${TS}`).first().waitFor();
  if (!question && !inDialog) defect("legal answers without seeing the escalation question: it is neither on the first tab nor in the answer dialog");
  return `escalated with a question → legal notified, in its queue, answered → back in review, the answer is in the history${answerOnPage ? " and on the page" : " (not on the first tab)"}`;
});

await test("review-steps", async () => {
  const title = `إعلان بمرحلتين ${TS}`;
  const preset = `مسار QA ${TS}`;
  const { page: owner, card } = await feature("multi_level_approval", { configure: true });
  try {
    const box = card.getByTestId("presets-card");
    await btn(box, L.flows.newPreset).click();
    await box.getByLabel(L.flows.presetName).fill(preset);
    // Already ticked when the organisation has no preset yet.
    const byDefault = box.getByLabel(L.flows.makeDefault);
    if (!(await byDefault.isChecked())) await byDefault.click();
    const steps = box.getByLabel(/^اسم المرحلة/);
    if ((await steps.count()) < 2) await btn(box, L.flows.addStep).click();
    await steps.nth(0).fill("مراجعة أولى");
    await steps.nth(1).fill("اعتماد المدير");
    await box.getByLabel(L.flows.stepRole).nth(0).selectOption("reviewer");
    await box.getByLabel(L.flows.stepRole).nth(1).selectOption("admin");
    await btn(box, L.common.save).first().click();
    await toast(owner, L.flows.presetSaved);
    const id = await seedAd(title);
    const creator = await as("creator");
    await open(creator, `/promotions/${id}`);
    await btn(creator.getByTestId("review-actions"), L.review.submit).click();
    await creator.getByTestId("submit-flow").getByText(preset).waitFor();
    await creator.getByRole("dialog").getByRole("button", { name: L.review.submit }).click();
    await status(id, "pending_review");

    const step = async (persona, nth) => {
      const page = await as(persona);
      const n = await bell(page, title);
      if (n.hit?.includes("{step}")) defect(`the step notification shows a raw placeholder: «${n.hit}»`);
      await open(page, `/promotions/${id}`);
      await btn(page.getByTestId("flow-panel").getByRole("listitem").nth(nth), L.flows.decideStep).click();
      await btn(page.getByRole("dialog"), L.review.confirmDecision).click();
      await toast(page, L.review.decidedToast);
      return n.hit;
    };
    const first = await step("reviewer", 0);
    await status(id, "in_review");
    const second = await step("admin", 1);
    await status(id, "approved");
    expect(first && second, `the approver of a step got no notification (${first} / ${second})`);
    const done = await bell(creator, title);
    if (/—\)/.test(done.hit ?? "")) defect(`the approval notification of a multi-step flow has no version number: «${done.hit}»`);
    await open(creator, `/promotions/${id}`);
    await chip(creator, "approved");
    return `preset created and applied; both steps approved by two people (${first})`;
  } finally {
    await q(db.from("approval_presets").update({ active: false, is_default: false }).eq("name", preset));
    await restoreFeatures();
  }
});

await test("overdue-counters", async () => {
  const title = `إعلان متأخر ${TS}`;
  const owner = await as("owner");
  const counts = async () => {
    await open(owner, "/dashboard");
    const tile = Number(await owner.getByTestId("agenda-filter-overdue").locator("span").first().innerText());
    await open(owner, "/queue");
    await owner.getByTestId("count-all").waitFor();
    await owner.getByRole("tab", { name: new RegExp(`^${L.review.queue.all}`) }).click();
    await sleep(500);
    const queue = await owner.getByTestId("queue-card").filter({ has: owner.getByText(L.review.queue.overdue, { exact: true }) }).count();
    const overview = (await rpc(owner, "workspace_overview", { _org: org.id })).overdue;
    return { tile, queue, overview };
  };
  const before = await counts();
  const id = await seedAd(title, { review_status: "pending_review", submitted_at: new Date(Date.now() - 10 * 86_400_000).toISOString() });
  const recent = await seedAd(`إعلان حديث ${TS}`, { review_status: "pending_review", submitted_at: new Date().toISOString() });
  const after = await counts();
  for (const [k, v] of Object.entries(after)) expect(v === before[k] + 1, `${k}: ${before[k]} → ${v}, expected +1 (${JSON.stringify(after)})`);
  expect(new Set(Object.values(after)).size === 1, `the counters differ: ${JSON.stringify(after)}`);
  await open(owner, `/promotions/${id}`);
  await owner.locator("header").getByText(L.summary.overdue, { exact: true }).waitFor();
  await db.from("promotions").update({ review_status: "archived" }).in("id", [id, recent]);
  return `an ad waiting 10 days without a deadline is overdue everywhere: tile ${after.tile}, queue ${after.queue}, server overview ${after.overview}, and on its own page`;
});

// ---- 25 risk, self-approval, withdrawal, variations ----------------------------------------------------------------
await test("risk-acceptance", async () => {
  const title = `إعلان بمخاطر ${TS}`;
  const boss = await localUser("risk", { role: "admin" });
  const { page: owner, card } = await feature("risk_acceptance", { configure: true });
  const box = card.getByTestId("risk-acceptors").getByRole("checkbox", { name: "QA risk" });
  await box.click(); // the box follows the server; the database check below decides
  await until(async () => (await q(db.from("org_members").select("can_accept_risk").eq("user_id", boss.id).single())).can_accept_risk, "the acceptor was saved");
  await owner.reload();
  const ids = [await seedAd(title, { review_status: "rejected" }), await seedAd(`${title} ب`, { review_status: "changes_requested" })];
  const creator = await as("creator");
  for (const id of ids) {
    await open(creator, `/promotions/${id}`);
    await btn(creator.getByTestId("risk-panel"), L.risk.request).click();
    const dlg = creator.getByRole("dialog");
    await dlg.getByLabel(L.risk.acceptor).selectOption(boss.id);
    await dlg.getByLabel(L.risk.reason).fill("موسم قصير والمخاطر محدودة");
    await btn(dlg, L.risk.send).click();
    await toast(creator, L.risk.requested);
    await status(id, "reviewing_risk");
  }
  const page = await signIn(boss);
  const n = await bell(page, title);
  if (!n.hit) defect(`the risk acceptor's notification does not say what it is about: ${vague(n)} (expected «${L.notif.risk_requested.replace("{title}", title)}»)`);
  for (const [i, action] of [[0, L.risk.accept], [1, L.risk.decline]]) {
    await open(page, `/promotions/${ids[i]}`);
    await btn(page.getByTestId("risk-panel"), L.risk.decide).click();
    await page.getByRole("dialog").getByLabel(L.risk.reason).fill("قرار المخاطر");
    await btn(page.getByRole("dialog"), action).click();
    await toast(page, L.risk.decided);
  }
  await status(ids[0], "risk_accepted");
  await status(ids[1], "changes_requested");
  expect((await lastNote(ID.creator, "risk_decided"))?.payload.title.startsWith(title), "no risk_decided notification for the creator in the database");
  const c = await bell(creator, title);
  if (!c.hit) defect(`the creator's notification of the risk decision does not say what it is about: ${vague(c)} (expected «${L.notif.risk_decided.replace("{title}", title)}»)`);
  await open(creator, `/promotions/${ids[0]}`);
  await creator.getByTestId("risk-panel").getByText(L.risk.notApproval).waitFor();
  return "acceptor chosen in the settings; one request accepted («not an approval»), one declined and back to its status";
});

await test("self-approval", async () => {
  const title = `اعتماد ذاتي ${TS}`;
  const rule = `قاعدة QA ${TS}`;
  const { page: owner, card } = await feature("self_approval", { configure: true });
  try {
    const box = card.getByTestId("self-approval-rules");
    await box.getByLabel(L.selfApproval.name).fill(rule);
    await btn(box, L.common.save).click();
    await box.getByText(rule).waitFor();
    const canRemove = (await box.getByRole("listitem").filter({ hasText: rule }).getByRole("button").count()) > 0;
    if (!canRemove) defect("a self-approval rule cannot be changed, stopped or deleted in the UI once it is saved");
    const id = await seedAd(title, { review_status: "pending_review", submitted_at: new Date().toISOString() });
    const creator = await as("creator");
    await open(creator, `/promotions/${id}`);
    await btn(creator, L.selfApproval.action).click();
    await btn(creator.getByRole("dialog"), L.review.confirmDecision).click();
    await toast(creator, L.selfApproval.done);
    await status(id, "approved");
    const d = await q(db.from("review_decisions").select("actor_id, actor_role").eq("promotion_id", id).single());
    expect(d.actor_id === ID.creator && d.actor_role === "self_approval", `sealed as ${JSON.stringify(d)}`);
    const n = await bell(owner, title);
    if (n.hit === null || /notif2\.|self_approval/.test(n.hit)) defect(`the owner's notification of a self-approval is not readable: «${n.hit ?? n.texts[0]}»`);
    return `rule saved; the creator approved the own clean ad, recorded as a self-approval; owner's bell: «${n.hit ?? n.texts[0]}»`;
  } finally {
    await q(db.from("self_approval_rules").update({ active: false }).eq("name", rule));
    await restoreFeatures();
  }
});

await test("withdrawal", async () => {
  const title = `إعلان للسحب ${TS}`;
  const { page: owner } = await feature("lifecycle");
  try {
    const id = await seedAd(title, { review_status: "approved", approved_at: new Date().toISOString() });
    await open(owner, `/promotions/${id}`);
    await owner.getByRole("tab", { name: L.ws.tab.info }).click();
    const panel = owner.getByTestId("lifecycle-panel");
    await btn(panel, L.lifecycle.markPublished).click();
    await btn(panel, L.lifecycle.markTakenDown).waitFor();
    expect((await ad(id, "published_at")).published_at, "the publication was not saved");
    const riyadh = new Date(Date.now() + 3 * 3600_000 - 3600_000).toISOString().slice(0, 16);
    await panel.getByLabel(L.lifecycle.noticeAt).fill(riyadh);
    await panel.getByLabel(L.lifecycle.reason).fill(`إشعار الجهة ${TS}`);
    await btn(panel, L.lifecycle.record).click();
    await panel.getByText(L.lifecycle.withdrawalDue).waitFor();
    expect((await ad(id, "withdrawal_due_at")).withdrawal_due_at, "no withdrawal deadline");
    const creator = await as("creator");
    const n = await bell(creator, title);
    if (!n.hit) defect(`the creator's withdrawal notification is generic: ${vague(n)} (expected «${L.notif.withdrawal_due.replace("{title}", title)}»)`);
    await btn(panel, L.lifecycle.markWithdrawn).click();
    await status(id, "withdrawn");
    await chip(owner, "withdrawn");
    await open(creator, `/promotions/${id}`);
    await chip(creator, "withdrawn");
    return "published → regulator notice with a computed deadline → withdrawn after the confirmation, seen by the creator";
  } finally {
    await restoreFeatures();
  }
});

await test("variations", async () => {
  const title = `إعلان بنسخ ${TS}`;
  await feature("upload_types");
  try {
    const id = await seedAd(title);
    const creator = await as("creator");
    await open(creator, `/promotions/${id}`);
    await creator.getByRole("tab", { name: L.ws.tab.info }).click();
    const card = creator.getByTestId("variations-card");
    await card.getByLabel(L.variations.newTitle).fill(`${title} — ب`);
    await btn(card, L.variations.add).click();
    await creator.waitForURL((u) => /promotions\/[0-9a-f-]{36}$/.test(u.pathname) && !u.pathname.endsWith(id));
    const other = new URL(creator.url()).pathname.split("/").at(-1);
    await creator.locator("main h1", { hasText: `${title} — ب` }).waitFor();
    await seedVersion(other, title);
    await open(creator, `/promotions/${id}`);
    await creator.getByRole("tab", { name: L.ws.tab.info }).click();
    await card.getByText(`${title} — ب`).waitFor();
    await btn(card, L.variations.submitAll).click();
    await toast(creator, L.variations.bulkDone.replace("{n}", 2).replace("{m}", 0));
    await status(id, "pending_review");
    await status(other, "pending_review");
    await chip(creator, "pending_review");
    return "a variation was created with its own page, and both were sent for review with one button";
  } finally {
    await restoreFeatures();
  }
});

// ---- 26–29 libraries -----------------------------------------------------------------------------------------------
const pdfFile = { name: `evidence-${TS}.pdf`, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n") };
await test("claims", async () => {
  const name = `ادعاء QA ${TS}`;
  const creator = await as("creator");
  await open(creator, "/claims");
  await btn(creator, L.claims.propose).click();
  let dlg = creator.getByRole("dialog");
  await dlg.getByLabel(L.claims.name, { exact: true }).fill(name);
  await dlg.getByLabel(L.claims.textAr).fill(`الأكثر مبيعاً في الرياض ${TS}`);
  await dlg.locator("input[type=file]").setInputFiles(pdfFile);
  await dlg.getByText(pdfFile.name).waitFor();
  await btn(dlg, L.common.save).click();
  await toast(creator, L.claims.saved);
  const row = (page) => page.getByTestId("claims-list").locator("> li").filter({ hasText: name });
  await btn(row(creator), L.products.edit).click();
  dlg = creator.getByRole("dialog");
  await dlg.getByLabel(L.claims.textAr).fill(`الأكثر مبيعاً في الرياض 2026 ${TS}`);
  await btn(dlg, L.common.save).click();
  await row(creator).getByText("2026").waitFor();
  const [popup] = await Promise.all([creator.waitForEvent("popup"), btn(row(creator), pdfFile.name).click()]);
  await sleep(1500);
  await popup.close().catch(() => {});
  const claim = await q(db.from("claims").select("id, status, substantiation").eq("name", name).single());
  const path = claim.substantiation[0]?.path;
  const file = await db.storage.from("evidence").download(path).catch((e) => ({ error: e }));
  expect(!file.error && file.data.size === pdfFile.buffer.length, `the evidence file is not in the storage (${path}: ${file.error?.message})`);
  await btn(row(creator), L.claims.submit).click();
  await row(creator).getByText(L.claims.statusOpt.pending_review).waitFor();
  expect((await btn(row(creator), L.claims.approve).count()) === 0, "the author can approve the own claim");

  const reviewer = await as("reviewer");
  await open(reviewer, "/claims");
  await btn(row(reviewer), L.claims.approve).click();
  await row(reviewer).getByText(L.claims.statusOpt.approved, { exact: true }).waitFor();

  const id = await seedAd(`إعلان بادعاء ${TS}`);
  await open(creator, `/promotions/${id}`);
  await creator.getByRole("tab", { name: L.ws.tab.info }).click();
  const linked = creator.getByTestId("linked-claims");
  await linked.getByLabel(L.claims.linkApproved).selectOption(claim.id);
  await btn(linked, L.claims.link).click();
  await linked.getByText(`2026 ${TS}`).waitFor();
  expect((await q(db.from("promotion_claims").select("claim_id").eq("promotion_id", id))).length === 1, "the link was not saved");
  await btn(linked, L.claims.unlink).click();
  await linked.getByText(L.claims.noneLinked).waitFor();
  // Expiry: the daily job marks what has passed its date.
  await q(db.from("claims").update({ expires_at: "2026-01-01" }).eq("id", claim.id));
  await q(db.rpc("claims_reminders"));
  await open(reviewer, "/claims");
  await row(reviewer).getByText(L.claims.statusOpt.expired, { exact: true }).waitFor();
  const owner = await as("owner");
  await open(owner, "/claims");
  await btn(row(owner), L.products.archive).click();
  await row(owner).getByText(L.claims.statusOpt.archived, { exact: true }).waitFor();
  return "proposed with a PDF, edited, evidence stored and opened, approved by the reviewer, linked to an ad and unlinked, expired by the daily job, archived";
});

await test("disclaimers", async () => {
  const name = `إفصاح QA ${TS}`;
  const owner = await as("owner");
  await open(owner, "/disclaimers");
  await btn(owner, L.disclaimers.add).click();
  let dlg = owner.getByRole("dialog");
  await dlg.getByLabel(L.claims.name).fill(name);
  await dlg.getByLabel(L.disclaimers.text).fill("تطبق الشروط والأحكام");
  await btn(dlg, L.common.save).click();
  const row = owner.getByTestId("disclaimers-list").locator("> li").filter({ hasText: name });
  await row.waitFor();
  await btn(row, L.products.edit).click();
  dlg = owner.getByRole("dialog");
  await dlg.getByLabel(L.disclaimers.text).fill("تطبق الشروط والأحكام المعلنة");
  await btn(dlg, L.common.save).click();
  await row.getByText("المعلنة").waitFor();
  await until(async () => (await row.count()) === 1, "one row for the disclaimer after the edit");
  const rows = await q(db.from("disclaimers").select("version, status").eq("name", name).order("version"));
  expect(rows.map((r) => `${r.version}${r.status}`).join() === "1archived,2active", `versions: ${JSON.stringify(rows)}`);
  if ((await row.getByRole("button", { name: /أرشفة|حذف|إيقاف/ }).count()) === 0) defect("a disclaimer cannot be archived, stopped or deleted in the UI (the server accepts status «archived»)");
  const creator = await as("creator");
  await open(creator, "/disclaimers");
  await creator.getByTestId("disclaimers-list").getByText(name).waitFor();
  expect((await btn(creator, L.disclaimers.add).count()) === 0, "a creator can add disclaimers");
  await q(db.from("disclaimers").update({ status: "archived" }).eq("name", name));
  return "created, edited (version 2, the first archived), read-only for the creator";
});

await test("products", async () => {
  const name = `منتج QA ${TS}`;
  const owner = await as("owner");
  await open(owner, "/products");
  await owner.getByRole("button", { name: L.products.add }).first().click();
  await owner.locator("#product-form").getByLabel(L.products.nameAr).fill(name);
  await owner.locator("button[form=product-form]").click();
  await toast(owner, L.products.saved);
  const row = owner.getByTestId("product-list").locator("> li").filter({ hasText: name });
  await btn(row.first(), L.products.edit).click();
  await owner.locator("#product-form").getByLabel(L.products.aliases).fill("اسم بديل");
  await owner.locator("button[form=product-form]").click();
  await until(async () => /بديل/.test(JSON.stringify(await q(db.from("products").select("*").eq("name_ar", name)))), "the edit was saved");
  await btn(row.first(), L.products.approve).click();
  await btn(owner.getByRole("dialog"), L.products.approve).click();
  await toast(owner, L.products.approvedToast);
  await until(async () => (await q(db.from("products").select("status").eq("name_ar", name)))[0].status === "approved", "approved in the database");
  await btn(row.first(), L.products.newVersion).click();
  await owner.locator("button[form=product-form]").click();
  await until(async () => (await q(db.from("products").select("id").eq("name_ar", name))).length === 2, "a second version");
  const creator = await as("creator");
  await open(creator, "/products");
  await creator.getByTestId("product-list").getByText(name).first().waitFor();
  await open(owner, "/products");
  await btn(row, L.products.archive).first().waitFor();
  for (let i = 0; i < 3 && (await btn(row, L.products.archive).count()); i++) {
    await btn(row, L.products.archive).first().click();
    await toast(owner, L.products.archivedToast);
    await sleep(800);
  }
  const left = await q(db.from("products").select("version, status").eq("name_ar", name));
  expect(left.every((p) => p.status === "archived"), `after archiving: ${JSON.stringify(left)}`);
  return "created, edited, approved, second version, visible to the creator, archived";
});

await test("company-rules", async () => {
  const code = `INT-QA-${TS.slice(-6).toUpperCase()}`;
  const text = `يجب ذكر اسم الفرع ورقم الخدمة ${TS} في نهاية كل إعلان مرئي`;
  const { page: owner } = await feature("internal_rules");
  await open(owner, "/company-rules");
  const box = owner.getByTestId("internal-rules");
  const upload = await box.getByText(/DOCX/).allInnerTexts();
  if (upload.length) defect(`/company-rules says it takes DOCX («${upload[0]}») but refuses Word files`);
  await btn(box, L.internalRules.add).click();
  await box.getByLabel(L.internalRules.code).fill(code);
  await box.getByLabel(L.internalRules.ruleTitle).fill(`قاعدة QA ${TS}`);
  await box.getByLabel(L.internalRules.instruction).fill(text);
  await btn(box, L.common.save).click();
  const row = (page) => page.getByTestId("internal-rules").getByRole("listitem").filter({ hasText: code });
  await row(owner).getByTestId("author-cannot-approve").waitFor();
  expect(await btn(row(owner), L.internalRules.approve).isDisabled(), "the author can approve the own rule");
  const admin = await as("admin");
  await open(admin, "/company-rules");
  await btn(row(admin), L.internalRules.approve).click();
  await until(async () => (await q(db.from("internal_rules").select("status").eq("code", code).single())).status === "active", "active in the database");
  // A similar rule is announced while it is being written.
  await open(owner, "/company-rules");
  await btn(box, L.internalRules.add).click();
  await box.getByLabel(L.internalRules.code).fill(`${code}-2`);
  await box.getByLabel(L.internalRules.ruleTitle).fill("قاعدة مكررة");
  await box.getByLabel(L.internalRules.instruction).fill(text);
  await box.getByTestId("rule-duplicates").getByText(code).waitFor({ timeout: 8000 });
  await btn(box, L.common.cancel).click();
  await btn(row(owner), L.products.edit).click();
  await box.getByLabel(L.internalRules.instruction).fill(`${text} والموقع`);
  await btn(box, L.common.save).click();
  await until(async () => /والموقع/.test((await q(db.from("internal_rules").select("instruction_ar").eq("code", code).single())).instruction_ar), "the edit was saved");
  const edited = await q(db.from("internal_rules").select("status, version").eq("code", code).single());
  await open(owner, "/company-rules");
  await btn(row(owner), L.flows.archive).click();
  await until(async () => (await q(db.from("internal_rules").select("status").eq("code", code).single())).status === "archived", "archived in the database");
  return `draft → approved by a second manager → duplicate warning → edited (then ${edited.status}, version ${edited.version}) → archived`;
});

// ---- 34–38 organisation --------------------------------------------------------------------------------------------
await test("team", async () => {
  const owner = await as("owner");
  const u = await localUser("invitee");
  await open(owner, `/org/${org.id}`);
  await owner.getByTestId("invite-open").click();
  const dlg = owner.getByRole("dialog");
  await dlg.getByLabel(L.auth.email).fill(u.email);
  await dlg.getByLabel(L.org.role).selectOption("creator");
  await dlg.getByTestId("invite-submit").click();
  const link = await owner.getByTestId("invite-created").locator("code").innerText();
  await sleep(1500);
  const mails = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${u.email}`)}`)).json();
  await btn(dlg, L.common.close).last().click();
  await owner.getByRole("tab", { name: new RegExp(L.org.invites) }).click();
  await owner.getByText(u.email).first().waitFor();

  const page = await newPage("invitee");
  await page.goto(link.replace(/^https?:\/\/[^/]+/, base));
  await page.waitForURL(/\/login/);
  await fillSignIn(page, u);
  await page.waitForURL(/\/invite\//, { timeout: 30000 });
  await btn(page, L.org.acceptInvite).click();
  await page.waitForURL(`**/org/${org.id}`, { timeout: 15000 });
  await page.getByText(org.name).first().waitFor();
  const member = () => q(db.from("org_members").select("role").eq("org_id", org.id).eq("user_id", u.id).maybeSingle());
  expect((await member())?.role === "creator", "the member was not added");

  await open(owner, `/org/${org.id}`);
  await owner.locator(`#role-${u.id}`).selectOption("viewer");
  await until(async () => (await member()).role === "viewer", "the new role was saved");
  await open(page, "/dashboard");
  await page.getByTestId("role-home").getByText(L.org.roles.viewer, { exact: true }).waitFor();
  const row = owner.getByTestId("member-list").getByRole("listitem").filter({ hasText: u.email });
  await btn(row, L.org.remove).click();
  await until(async () => (await member()) === null, "the member was removed");
  await until(async () => (await row.count()) === 0, "the removed member left the list");
  allow(/\[invitee\] HTTP 406 GET \/rest\/v1\/organizations/, /\[invitee\] HTTP 403 POST \/rest\/v1\/rpc\/my_subscription/); // no longer a member
  await open(page, `/org/${org.id}`);
  await sleep(2500);
  const text = await page.locator("main").innerText();
  expect(!text.includes("owner@demo.saleem.app"), "the removed member still sees the team");
  // An open invitation can be revoked, and its link stops working.
  await owner.getByTestId("invite-open").click();
  await dlg.getByLabel(L.auth.email).fill(u.email);
  await dlg.getByTestId("invite-submit").click();
  const link2 = await owner.getByTestId("invite-created").locator("code").innerText();
  await btn(dlg, L.common.close).last().click();
  await owner.getByRole("tab", { name: new RegExp(L.org.invites) }).click();
  await btn(owner.getByRole("listitem").filter({ hasText: u.email }), L.org.revoke).click();
  await until(async () => (await q(db.from("org_invites").select("revoked_at").eq("email", u.email).is("accepted_at", null).single())).revoked_at, "the invitation was revoked");
  allow(/\[invitee\] HTTP 400 POST \/rest\/v1\/rpc\/accept_org_invite/);
  await page.goto(link2.replace(/^https?:\/\/[^/]+/, base));
  await ready(page);
  await btn(page, L.org.acceptInvite).click();
  await page.getByRole("alert").getByText(L.quota.invite_invalid).waitFor();
  return `invitation link shown (${mails.messages_count ?? mails.total ?? 0} emails sent by the app) → signed in → joined → role changed → removed (the company page then says «${text.replace(/\s+/g, " ").slice(0, 160)}»); a revoked invitation is refused`;
});

await test("campaigns", async () => {
  const name = `حملة QA ${TS}`;
  const owner = await as("owner");
  await open(owner, `/org/${org.id}`);
  await owner.getByRole("tab", { name: new RegExp(L.org.campaigns) }).click();
  await btn(owner, L.org.newCampaign).click();
  await owner.getByLabel(L.org.campaignName).fill(name);
  await owner.getByLabel(new RegExp(L.org.brand)).fill("علامة QA");
  await btn(owner, L.org.addCampaign).click();
  await owner.getByRole("link", { name: new RegExp(name) }).click();
  await owner.waitForURL(/\/campaigns\//);
  await owner.locator("main h1", { hasText: name }).waitFor();
  const cid = new URL(owner.url()).pathname.split("/").at(-1);
  await owner.getByText(L.org.noChecks).waitFor();
  const href = await owner.locator("main").getByRole("link", { name: L.nav.newCheck }).getAttribute("href");
  const title = `إعلان الحملة ${TS}`;
  await newText(owner, href, { title, text: "محتوى إعلاني مدفوع: قهوة المؤسسة متوفرة الآن." });
  const p = await until(() => q(db.from("promotions").select("id, campaign_id").eq("title", title).maybeSingle()), "the ad exists");
  expect(p.campaign_id === cid, "the ad is not attached to the campaign");
  await analysed(p.id);
  await open(owner, `/org/${org.id}/campaigns/${cid}`);
  await owner.getByRole("link", { name: new RegExp(title) }).waitFor();
  await open(owner, `/org/${org.id}`);
  await owner.getByRole("tab", { name: new RegExp(L.org.campaigns) }).click();
  const progress = await owner.getByRole("link", { name: new RegExp(name) }).innerText();
  expect(/1/.test(progress), `the campaign row does not count the ad: ${progress}`);
  return `created, opened, an ad started from it is attached, listed and counted (${progress.split("\n").slice(-1)[0]})`;
});

await test("roles-and-settings", async () => {
  const owner = await as("owner");
  await open(owner, "/features");
  const box = owner.getByTestId("org-settings");
  const field = box.getByLabel(L.orgSettings.brandAliases);
  await field.waitFor();
  await sleep(500);
  const before = await field.inputValue();
  await field.fill(`${before ? `${before}، ` : ""}علامة ${TS}`);
  await btn(box, L.common.save).click();
  await toast(owner, L.orgSettings.saved);
  await owner.reload();
  await until(async () => (await field.inputValue().catch(() => "")).includes(TS), "the setting survives a reload");
  await field.fill(before);
  await btn(box, L.common.save).click();
  await until(async () => !JSON.stringify(await q(db.from("org_settings").select("brand_aliases").eq("org_id", org.id).single())).includes(TS), "the setting was put back");
  // The roles of the demo organisation are all in use: an own organisation shows switching a role off and on.
  const boss = await localUser("boss");
  const own = await q(db.from("organizations").insert({ name: `مؤسسة QA ${TS}`, created_by: boss.id }).select("id").single());
  await q(db.from("org_members").upsert({ org_id: own.id, user_id: boss.id, role: "owner", email: boss.email, display_name: "QA boss" }));
  const page = await signIn(boss);
  await open(page, "/roles");
  const sw = page.getByTestId("org-roles-config").getByRole("listitem").filter({ hasText: L.rolesPage.desc.legal }).getByRole("switch");
  await sw.waitFor();
  const was = await sw.getAttribute("aria-checked");
  for (const want of [was === "true" ? "false" : "true", was]) {
    await sw.click();
    await until(async () => (await sw.getAttribute("aria-checked")) === want, `the legal role is ${want}`);
    await until(async () => {
      const f = (await q(db.from("org_settings").select("features").eq("org_id", own.id).single())).features;
      return (f.enabled_roles ?? []).includes("legal") === (want === "true");
    }, "saved in the database");
    await page.reload();
    await sw.waitFor();
    expect((await sw.getAttribute("aria-checked")) === want, "the role switch does not survive a reload");
  }
  await page.getByTestId("permission-matrix").waitFor();
  return `brand names saved, reloaded and restored; the legal role ${was === "true" ? "off → on" : "on → off"} survives a reload; permission matrix shown`;
});

await test("partner", async () => {
  const label = `وكالة QA ${TS}`;
  const email = `partner-${TS}@qa-company.test`;
  const { page: owner } = await feature("partners");
  await open(owner, `/org/${org.id}`);
  await owner.getByRole("tab", { name: L.team.partnersTab }).click();
  const box = owner.getByTestId("partners-card");
  await btn(box, L.partner.newLink).click();
  await box.getByLabel(L.partner.linkLabel).fill(label);
  await box.getByLabel(L.partner.terms).fill("نلتزم بالأنظمة ولا ننشر قبل الاعتماد.");
  await btn(box, L.partner.createLink).click();
  const url = (await box.getByRole("status").locator("code").innerText()).replace(/^https?:\/\/[^/]+/, "");
  const { id: linkId } = await q(db.from("partner_links").select("id").eq("label", label).single());

  const page = await newPage("partner");
  await open(page, url);
  const otp = page.getByTestId("partner-otp");
  await otp.getByLabel(L.auth.email).fill(email);
  await btn(otp, L.partner.sendCode).click();
  await otp.getByLabel(L.partner.code).waitFor({ timeout: 15000 });
  const code = await until(async () => {
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (!list.messages?.length) return null;
    const m = await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}`)).json();
    return { digits: /\b(\d{6})\b/.exec(m.Text)?.[1], link: /href="([^"]+)"/.exec(m.HTML)?.[1].replace(/&amp;/g, "&") };
  }, "the email with the code arrives in Mailpit", 15000);
  if (code.digits) {
    await otp.getByLabel(L.partner.code).fill(code.digits);
    await btn(otp, L.partner.verify).click();
  } else {
    defect(`the partner page asks for a 6-digit code («${L.partner.codeSent}») but the email holds only a sign-in link`);
    // What a person can still do: open the link. Only when it comes back to the local build.
    const back = new URL(code.link).searchParams.get("redirect_to");
    expect(code.link.startsWith(api) && back?.startsWith(base), `the link of the email leads elsewhere: ${back}`);
    await page.goto(code.link);
  }
  const terms = page.getByTestId("partner-terms");
  await terms.getByText(L.partner.acceptTerms).click();
  await btn(terms, L.partner.continue).click();
  await page.getByText(L.partner.pending).waitFor();
  const { data: users } = await db.auth.admin.listUsers({ perPage: 200 });
  const uid = users.users.find((x) => x.email === email).id;
  localUsers.push(uid);
  const title = `إعلان الوكالة ${TS}`;
  const form = page.getByTestId("partner-new");
  await form.getByLabel(L.promo.fieldTitle).fill(title);
  await form.getByRole("checkbox", { name: L.promo.channel.snapchat }).check();
  await btn(form, L.partner.create).click();
  await page.waitForURL(/\/promotions\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const id = new URL(page.url()).pathname.split("/").at(-1);
  await page.locator("main h1", { hasText: title }).waitFor();
  await seedVersion(id, title, uid);
  await open(page, `/promotions/${id}`);
  await submitForReview(page);
  await status(id, "pending_review");

  await open(owner, "/queue");
  await owner.getByTestId("queue-card").filter({ hasText: title }).waitFor();
  const n = await bell(owner, label, { reload: false });
  if (!n.hit) defect(`the owner's «new partner waits» notification is generic (${n.texts.filter((x) => x === L.notifications.generic).length} × «${L.notifications.generic}»)`);
  else if (/\{link\}/.test(n.hit)) defect(`the partner notification shows a raw placeholder: «${n.hit}»`);
  await open(owner, `/org/${org.id}`);
  await owner.getByRole("tab", { name: L.team.partnersTab }).click();
  await btn(box.getByRole("listitem").filter({ hasText: email }), L.partner.approve).click();
  await until(async () => (await q(db.from("org_members").select("access_status").eq("user_id", uid).single())).access_status === "active", "the partner was approved");
  expect((await bell(page, org.name)).hit === L.notif2.partner_approved.replace("{org}", org.name), "the partner is not told of the approval");
  await page.getByTestId("my-partner-links").waitFor();
  await open(page, `/partner/link/${linkId}`);
  await page.getByTestId("partner-mine").getByText(title).waitFor();
  expect((await page.getByText(L.partner.pending).count()) === 0, "still pending after the approval");
  // Close it: rotate (the old address dies), then deactivate, then an expired link.
  await btn(box.getByRole("listitem").filter({ hasText: label }), L.partner2.rotate).click();
  const next = await until(async () => {
    const x = (await box.getByRole("status").locator("code").innerText().catch(() => "")).replace(/^https?:\/\/[^/]+/, "");
    return x && x !== url && x;
  }, "a new address after the rotation");
  const guest = await newPage("guest");
  await open(guest, url);
  await guest.getByText(L.partner.invalidTitle).waitFor();
  await open(guest, next);
  await guest.getByTestId("partner-otp").waitFor();
  await btn(box.getByRole("listitem").filter({ hasText: label }), L.partner.deactivate).click();
  await box.getByRole("listitem").filter({ hasText: label }).getByText(L.partner.inactive).waitFor();
  await open(guest, next);
  await guest.getByText(L.partner.invalidTitle).waitFor();
  await q(db.from("partner_links").update({ active: true, expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", linkId));
  await open(guest, next);
  await guest.getByText(L.partner.invalidTitle).waitFor();
  await btn(box.getByRole("listitem").filter({ hasText: email }), L.partner.remove).click();
  await until(async () => (await q(db.from("org_members").select("user_id, access_status").eq("user_id", uid).maybeSingle()))?.access_status !== "active", "the partner was removed");
  return `link created, signed in with ${code.digits ? "the code" : "the LINK"} of the email, terms, ad created and sent, seen in the queue, access approved, link page works; rotated, deactivated and expired links are refused; partner removed`;
});

await test("api-and-webhooks", async () => {
  const name = `مفتاح QA ${TS}`;
  const { page: owner, card } = await feature("api", { configure: true });
  try {
    const box = card.getByTestId("integrations");
    await box.getByLabel(L.integrations.keyName).fill(name);
    await btn(box, L.integrations.createKey).click();
    const key = await box.getByRole("status").locator("code").innerText();
    expect(/^slm_/.test(key), `the key looks wrong: ${key.slice(0, 6)}`);
    const id = await seedAd(`إعلان API ${TS}`);
    const { current_version_id: vid } = await ad(id, "current_version_id");
    const call = (path) => fetch(`${api}/functions/v1/api/v1/${path}`, { headers: { Authorization: `Bearer ${key}` } });
    const ok = await call(`versions/${vid}/findings`);
    expect(ok.status === 200 && (await ok.json()).data.version.id === vid, `the API answered ${ok.status}`);
    expect((await call("promotions")).status === 403, "a key without the scope reads advertisements");
    await open(owner, "/features");
    await btn(owner.getByTestId("feature-api"), L.feat2.configure).click();
    const row = box.getByRole("listitem").filter({ hasText: name });
    await row.waitFor();
    expect(!(await box.innerText()).includes(key), "the key is shown again after a reload");
    await btn(row, L.integrations.revoke).click();
    await row.getByText(L.integrations.revoked).waitFor();
    expect((await call(`versions/${vid}/findings`)).status === 401, "a revoked key still works");
    // Webhooks: a private address is refused; a name that never resolves keeps the delivery on this computer.
    allow(/\[owner\] HTTP 400 POST \/rest\/v1\/rpc\/save_webhook_endpoint/);
    await box.getByLabel(L.integrations.url).fill("https://127.0.0.1/hook");
    await btn(box, L.integrations.addHook).click();
    const refusal = owner.locator("[data-sonner-toast]").first();
    await refusal.waitFor({ timeout: 8000 });
    const said = (await refusal.innerText()).replace(/\s+/g, " ");
    expect((await q(db.from("webhook_endpoints").select("id").eq("url", "https://127.0.0.1/hook"))).length === 0, "a private address was saved");
    const url = `https://hook-${TS}.invalid/saleem`;
    await box.getByLabel(L.integrations.url).fill(url);
    await btn(box, L.integrations.addHook).click();
    const hook = box.getByRole("listitem").filter({ hasText: url });
    await hook.waitFor();
    const { id: hid } = await q(db.from("webhook_endpoints").select("id").eq("url", url).single());
    await btn(hook, L.integrations.copySecret).click();
    await toast(owner, L.integrations.secretCopied);
    // A decision in the app queues one delivery for it.
    const pid = await seedAd(`إعلان Webhook ${TS}`, { review_status: "in_review", assigned_reviewer_id: ID.reviewer, submitted_at: new Date().toISOString() });
    const reviewer = await as("reviewer");
    await open(reviewer, `/promotions/${pid}`);
    await decide(reviewer, "approve");
    const d = await until(() => q(db.from("webhook_deliveries").select("event, status").eq("endpoint_id", hid).limit(1).maybeSingle()), "a delivery is queued");
    expect(d.event === "review.decided", `queued ${d.event}`);
    await open(owner, "/features");
    await btn(owner.getByTestId("feature-api"), L.feat2.configure).click();
    await hook.getByText(L.integrations.event.review_decided).or(hook.getByText("review.decided")).first().waitFor();
    await btn(hook, L.partner.deactivate).click();
    await hook.getByText(L.partner.inactive).waitFor();
    return `key shown once, answered 200 / 403 (scope) / 401 (revoked); private address refused («${said.slice(0, 60)}»); endpoint added, secret copied, «${d.event}» queued (${d.status}), endpoint stopped`;
  } finally {
    await q(db.from("webhook_endpoints").delete().like("url", `%${TS}%`));
    await restoreFeatures();
  }
});

// ---- 40 platform admin ---------------------------------------------------------------------------------------------
let adminPage;
async function platformAdmin() {
  if (adminPage) return adminPage;
  const u = await localUser("platform");
  await q(db.from("user_roles").insert({ user_id: u.id, role: "admin" }));
  await q(db.from("personal_workspaces").upsert({ user_id: u.id })).catch(() => {});
  adminPage = await signIn(u);
  return adminPage;
}
await test("admin-metrics", async () => {
  const page = await platformAdmin();
  await open(page, "/admin/metrics");
  await page.locator("main h1", { hasText: L.metrics.title }).waitFor();
  await page.getByText(L.metrics.byModel).waitFor();
  await page.getByText(L.metrics.days.replace("{n}", 90)).click();
  await sleep(1500);
  await page.getByText(L.metrics.daily).waitFor();
  const owner = await as("owner");
  await open(owner, "/admin/metrics");
  await owner.getByText(L.access.notForRoleTitle).waitFor();
  return "figures for 30 and 90 days; a company owner is refused";
});

await test("admin-rules", async () => {
  const page = await platformAdmin();
  const label = `qa-${TS}`;
  await open(page, "/admin/rules");
  // Known product defect: a draft made while the first list request is still running stays invisible until a reload.
  await page.locator("main").getByText(L.rulesAdmin.active, { exact: true }).waitFor();
  await page.getByLabel(L.rulesAdmin.newLabel).fill(label);
  await btn(page, L.rulesAdmin.createDraft).click();
  const v = await until(() => q(db.from("rulebook_versions").select("id, status, is_active").eq("version_label", label).maybeSingle()), "the draft exists");
  expect(v.status === "draft" && !v.is_active, `the draft is ${JSON.stringify(v)}`);
  const count = async (id) => (await q(db.from("rules").select("id").eq("rulebook_version_id", id))).length;
  const active = await q(db.from("rulebook_versions").select("id").eq("is_active", true).single());
  expect((await count(v.id)) === (await count(active.id)), "the draft does not hold a copy of every rule");
  const card = page.locator("main form").locator("xpath=..").filter({ hasText: label });
  await card.waitFor();
  await card.locator("input[name=changelog]").fill(`تجربة ${TS}`);
  await btn(card.locator("form"), L.common.save).click();
  await until(async () => (await q(db.from("rulebook_versions").select("changelog").eq("id", v.id).single())).changelog === `تجربة ${TS}`, "the change log was saved");
  const rule = card.getByRole("listitem").first();
  const code = (await rule.innerText()).split("\n")[0].trim();
  const titleOf = async () => (await q(db.from("rules").select("title_ar").eq("rulebook_version_id", v.id).eq("code", code).single())).title_ar;
  const was = await titleOf();
  const dlg = page.getByRole("dialog");
  await btn(rule, L.rulesAdmin.edit).click();
  await dlg.getByLabel(L.rulesAdmin.titleAr).fill(`${was} QA`);
  await btn(dlg, L.common.cancel).click();
  await sleep(500);
  expect((await titleOf()) === was, "a discarded edit was saved");
  await btn(rule, L.rulesAdmin.edit).click();
  expect((await dlg.getByLabel(L.rulesAdmin.titleAr).inputValue()) === was, "the form remembers a discarded edit");
  await dlg.getByLabel(L.rulesAdmin.titleAr).fill(`${was} QA`);
  await btn(dlg, L.common.save).click();
  await until(async () => (await titleOf()) === `${was} QA`, "the edit was saved");
  await btn(card, L.rulesAdmin.to.legal_review).click();
  await card.getByText(L.rulesAdmin.status.legal_review, { exact: true }).waitFor();
  await btn(card, L.rulesAdmin.backToDraft).click();
  await card.getByText(L.rulesAdmin.status.draft, { exact: true }).waitFor();
  const still = await q(db.from("rulebook_versions").select("id").eq("is_active", true).single());
  expect(still.id === active.id, "the active rulebook changed");
  return `draft with every rule copied, change log saved, edit of ${code} discarded then saved, legal review and back; not published on purpose`;
});

await test("admin-eval", async () => {
  const page = await platformAdmin();
  await open(page, "/admin/eval");
  await page.locator("main h1", { hasText: L.admin.evalTitle }).waitFor();
  const runs = (await q(db.from("eval_runs").select("id"))).length;
  if (!runs) await page.getByText(L.admin.evalEmptyTitle).waitFor();
  else await page.getByText(L.admin.recall).first().waitFor();
  return runs ? `${runs} evaluation runs shown` : "opens with its empty state (evaluations are written by the backend script, the page only shows them)";
});

await test("admin-calibration", async () => {
  // The table lists rules that have findings: one finding is added to a seeded ad.
  const id = await seedAd(`إعلان معايرة ${TS}`);
  const { current_version_id: sid } = await ad(id, "current_version_id");
  const run = await q(db.from("analysis_runs").select("id").eq("submission_id", sid).single());
  const rule = await q(db.from("rules").select("id, code").eq("is_active", true).limit(1).single());
  await q(db.from("findings").insert({ run_id: run.id, submission_id: sid, rule_id: rule.id, rule_code: rule.code, severity: "warning", confidence: 0.9, source: "deterministic", evidence_type: "caption", explanation_ar: "ملاحظة تجربة", explanation_en: "QA finding" }));
  const page = await platformAdmin();
  await open(page, "/admin/calibration");
  const row = page.getByTestId("calibration-table").locator("tbody tr").filter({ hasText: rule.code }).first();
  if (!(await row.waitFor({ timeout: 6000 }).then(() => true, () => false))) {
    // Is it only the default period? «to» is the UTC day, but the server is asked for the Riyadh day (+03:00).
    const riyadh = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
    const to = page.getByLabel(L.analytics.to);
    const shown = await to.inputValue();
    expect(shown !== riyadh, "the rule of today's finding is not in the table");
    await to.fill(riyadh);
    await row.waitFor();
    defect(`calibration hides today's findings between 00:00 and 03:00 Riyadh time: «${L.analytics.to}» starts at ${shown} while it is ${riyadh} in Riyadh; choosing ${riyadh} shows them`);
  }
  const notes = async () => Number(await row.locator("td").last().locator("bdi").innerText());
  const before = await notes();
  await btn(row, L.calibration.addNote).click();
  await page.getByLabel(L.calibration.noteFor.replace("{code}", rule.code)).fill(`اقتراح ${TS}`);
  await btn(page, L.common.save).click();
  await toast(page, L.calibration.noteSaved);
  await until(async () => (await notes()) === before + 1, "the note counter goes up");
  return `a note on ${rule.code} is saved and counted (${before} → ${before + 1})`;
});

// ---- end -----------------------------------------------------------------------------------------------------------
await restoreFeatures();
await browser.close();
for (const id of localUsers) {
  await db.from("org_members").delete().eq("user_id", id);
  await db.from("user_roles").delete().eq("user_id", id);
  await db.auth.admin.deleteUser(id); // refused when the account has written history: it then stays without any role
}
const drafts = (await db.from("rulebook_versions").select("id").eq("version_label", `qa-${TS}`).eq("status", "draft").eq("is_active", false)).data ?? [];
for (const { id } of drafts) {
  await db.from("rules").delete().eq("rulebook_version_id", id);
  await db.from("rulebook_versions").delete().eq("id", id);
}
await db.from("products").update({ status: "archived" }).eq("org_id", org.id).like("name_ar", `%${TS}%`);
// Seeded ads leave the queue, so the next run (and the other suites) start from the same counters.
await db.from("promotions").update({ review_status: "archived" }).eq("org_id", org.id).like("title", `%${TS}%`).in("review_status", ["pending_review", "in_review", "escalated", "reviewing_risk"]);
if (defects.length) console.log(`\nproduct findings:\n${defects.map((d) => `- ${d}`).join("\n")}`);
const failed = results.filter(([, ok]) => !ok).map(([n]) => n);
console.log(`\n${results.length - failed.length} of ${results.length} journeys passed${failed.length ? `; failed: ${failed.join(", ")}` : ""}; ${defects.length} product findings`);
process.exit(failed.length ? 1 : 0);
