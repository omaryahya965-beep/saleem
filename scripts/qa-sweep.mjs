// QA bug sweep of the D249 redesigned screens — ISOLATED STACK ONLY, one browser, heavy-op lock held.
//   node scripts/isolated-stack.mjs run -- node scripts/qa-sweep.mjs [--base http://127.0.0.1:4183] [--out D:\saleem-shots\qa3\sweep] [--only ar-d,en-m]
// For each configuration (ar/en × desktop 1440×900 / mobile 390×844) it opens the redesigned screens as a visitor, the
// individual demo, the organisation owner and a reviewer (sessions from the real demo-login broker, injected into the
// app's storage) and records: page errors, console errors, API responses ≥ 400 (406 «0 rows» excepted), horizontal
// overflow, skeletons still visible after ~15 s, an empty <main>, error states, a wrong redirect, the document
// direction, and links that point to an unknown route. Screenshots (full page) go to --out, never the repository.
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const apiUrl = (process.env.SUPABASE_LOCAL_URL ?? "").replace(/\/$/, "");
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d$/.test(apiUrl)) {
  console.error("qa-sweep: run through `node scripts/isolated-stack.mjs run -- node scripts/qa-sweep.mjs`");
  process.exit(2);
}
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const base = arg("base", "http://127.0.0.1:4181");
const out = arg("out", "D:\\saleem-shots\\qa3\\sweep");
const only = (arg("only", "") ?? "").split(",").filter(Boolean);
mkdirSync(out, { recursive: true });
const storageKey = `sb-${new URL(apiUrl).hostname.split(".")[0]}-auth-token`;

const issues = [];
const flag = (cfg, who, route, kind, what) => {
  issues.push({ cfg, who, route, kind, what });
  console.log(`!! ${cfg} ${who} ${route} [${kind}] ${what}`);
};

async function demoSession(persona) {
  const res = await fetch(`${apiUrl}/functions/v1/demo-login`, {
    method: "POST",
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, "content-type": "application/json" },
    body: JSON.stringify({ persona }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.token_hash) throw new Error(`demo-login ${persona}: ${res.status}`);
  const db = createClient(apiUrl, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.auth.verifyOtp({ type: "magiclink", token_hash: body.token_hash });
  if (error) throw error;
  return { db, session: data.session, user: data.user };
}

// Real ids for detail pages.
const owner = await demoSession("owner");
const reviewer = await demoSession("reviewer");
const individual = await demoSession("individual");
const orgId = (await owner.db.from("org_members").select("org_id").eq("user_id", owner.user.id)).data?.[0]?.org_id;
const orgPromo = (await owner.db.from("promotions").select("id, current_version_id").eq("org_id", orgId).not("current_version_id", "is", null).order("updated_at", { ascending: false }).limit(1)).data?.[0];
const myPromo = (await individual.db.from("promotions").select("id, current_version_id").eq("owner_id", individual.user.id).not("current_version_id", "is", null).limit(1)).data?.[0];
console.log(`org ${orgId ? "ok" : "missing"}, org ad ${orgPromo ? "ok" : "missing"}, personal ad ${myPromo ? "ok" : "missing"}`);

const ROUTES = {
  visitor: ["/", "/pricing", "/login", "/login?demo=individual", "/signup?plan=creator&interval=month", "/rules", "/rules/COM-01", "/rules/NOPE-99", "/checks/d0000000-0000-0000-0000-000000000001", "/share/not-a-token"],
  individual: ["/dashboard", "/new", "/promotions", ...(myPromo ? [`/promotions/${myPromo.id}`, `/checks/${myPromo.current_version_id}`, `/promotions/${myPromo.id}/fix`] : []), "/studio", "/ask", "/rules", "/rules/MAW-01", "/settings", "/billing", "/billing?plan=creator&interval=month", "/pricing"],
  owner: ["/dashboard", "/new", "/promotions", ...(orgPromo ? [`/promotions/${orgPromo.id}`, `/checks/${orgPromo.current_version_id}`] : []), "/queue", ...(orgId ? [`/org/${orgId}`] : []), "/rules", "/rules/INT-001", "/features", "/billing", "/billing?plan=business&interval=year"],
  reviewer: ["/dashboard", "/queue", "/rules"],
};
const SESS = { visitor: null, individual: individual.session, owner: owner.session, reviewer: reviewer.session };
const CONFIGS = [
  { id: "ar-d", lang: "ar", viewport: { width: 1440, height: 900 } },
  { id: "en-d", lang: "en", viewport: { width: 1440, height: 900 } },
  { id: "ar-m", lang: "ar", viewport: { width: 390, height: 844 }, mobile: true },
  { id: "en-m", lang: "en", viewport: { width: 390, height: 844 }, mobile: true },
].filter((c) => !only.length || only.includes(c.id));

const browser = await chromium.launch();
let loads = 0;
try {
  for (const cfg of CONFIGS)
    for (const [who, routes] of Object.entries(ROUTES)) {
      const ctx = await browser.newContext({ viewport: cfg.viewport, isMobile: cfg.mobile, hasTouch: cfg.mobile, deviceScaleFactor: 1 });
      await ctx.addInitScript(
        ([key, value, l]) => {
          localStorage.setItem("saleem-lang", l);
          if (value) localStorage.setItem(key, value);
        },
        [storageKey, SESS[who] ? JSON.stringify(SESS[who]) : "", cfg.lang],
      );
      const page = await ctx.newPage();
      const errs = [];
      page.on("pageerror", (e) => errs.push(`pageerror: ${e.message.slice(0, 180)}`));
      page.on("console", (m) => {
        if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(`console: ${m.text().slice(0, 180)}`);
      });
      page.on("response", (r) => {
        const u = r.url();
        if (r.status() >= 400 && r.status() !== 406 && u.startsWith(apiUrl)) errs.push(`HTTP ${r.status()} ${r.request().method()} ${u.replace(apiUrl, "").replace(/\?.*/, "")}`);
        if (r.status() >= 400 && u.startsWith(base)) errs.push(`HTTP ${r.status()} ${u.replace(base, "")}`);
      });
      for (const route of routes) {
        errs.length = 0;
        loads++;
        await page.goto(`${base}${route}`, { waitUntil: "load" }).catch((e) => flag(cfg.id, who, route, "nav", e.message.slice(0, 80)));
        const ready = await page.locator("html[data-app-ready]").waitFor({ state: "attached", timeout: 30000 }).then(() => true, () => false);
        if (!ready) flag(cfg.id, who, route, "ready", "app never became ready");
        await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(500);
        const busy = page.locator('[aria-busy="true"]:visible, [class*="skeleton"]:visible');
        if (await busy.count()) {
          await page.waitForTimeout(8000);
          if (await busy.count()) flag(cfg.id, who, route, "loading", `still loading after ~25 s (${await busy.count()} busy elements)`);
        }
        const path = new URL(page.url()).pathname + new URL(page.url()).search;
        const want = route.split("#")[0];
        if (who !== "visitor" && path.startsWith("/login")) flag(cfg.id, who, route, "redirect", `signed-in user sent to ${path}`);
        else if (!path.startsWith(want.split("?")[0]) && !(route.startsWith("/checks/") && path.startsWith("/promotions/"))) // v2: a check is a version of a promotion
          flag(cfg.id, who, route, "redirect", `ended on ${path}`);
        const dir = await page.locator("html").getAttribute("dir");
        if (dir !== (cfg.lang === "ar" ? "rtl" : "ltr")) flag(cfg.id, who, route, "dir", `html dir=${dir}`);
        const main = ((await page.locator("main").first().innerText().catch(() => "")) ?? "").trim();
        if (!main) flag(cfg.id, who, route, "empty", "empty <main>");
        if (await page.locator("[data-testid^=error-]:visible").count()) flag(cfg.id, who, route, "error-state", await page.locator("[data-testid^=error-]:visible").first().innerText().catch(() => "error state"));
        if (/(?:^|\n)(404|Not Found|الصفحة غير موجودة)/.test(main)) flag(cfg.id, who, route, "404", "not-found page");
        const overflow = await page.evaluate(() => {
          const w = document.documentElement.clientWidth;
          const sw = document.documentElement.scrollWidth;
          if (sw <= w + 1) return null;
          // The widest offenders, to name them in the report.
          const wide = [...document.querySelectorAll("body *")]
            .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > w + 1 || r.left < -1); })
            .filter((el) => !el.closest("[data-radix-popper-content-wrapper], [role=dialog]"))
            .slice(0, 3)
            .map((el) => `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? "[" + el.getAttribute("data-testid") + "]" : ""}.${String(el.className).split(" ").slice(0, 3).join(".")} (${Math.round(el.getBoundingClientRect().left)}→${Math.round(el.getBoundingClientRect().right)})`);
          return `scrollWidth ${sw} > ${w}: ${wide.join(" | ")}`;
        });
        if (overflow) flag(cfg.id, who, route, "overflow", overflow);
        // Internal links that do not belong to any known route family.
        const bad = await page.evaluate(() => {
          const known = /^\/(|dashboard|new|promotions|checks|queue|org|rules|company-rules|claims|disclaimers|products|roles|features|billing|pricing|analytics|audit|ask|studio|settings|archive|login|signup|welcome|forgot-password|reset-password|individuals|business|sample|legal|verify|share|partner|invite|admin)(\/|\?|#|$)/;
          return [...document.querySelectorAll("a[href^='/']")].map((a) => a.getAttribute("href")).filter((h) => !known.test(h) && !/\.(pdf|mp4|png|jpg|svg|webm|zip|csv)$/.test(h));
        });
        if (bad.length) flag(cfg.id, who, route, "link", `unknown internal links: ${[...new Set(bad)].slice(0, 5).join(", ")}`);
        for (const e of [...new Set(errs)]) flag(cfg.id, who, route, e.startsWith("pageerror") ? "pageerror" : e.startsWith("HTTP") ? "http" : "console", e);
        const name = `${cfg.id}-${who}-${route.replace(/[^a-z0-9]+/gi, "_").slice(0, 50) || "home"}.png`;
        await page.screenshot({ path: join(out, name), fullPage: true }).catch(() => {});
      }
      await ctx.close();
    }
} finally {
  await browser.close();
}
writeFileSync(join(out, "sweep.json"), JSON.stringify({ base, loads, issues }, null, 2));
const byKind = issues.reduce((m, i) => ((m[i.kind] = (m[i.kind] ?? 0) + 1), m), {});
console.log(`\n${loads} page loads, ${issues.length} issues ${JSON.stringify(byKind)}`);
