// QA: captures real response shapes from the isolated stack (owner persona) for the e2e network mocks
// (scripts/mock-auth.mjs), so mocked pages render like the real ones. Light (no browser).
//   node scripts/isolated-stack.mjs run -- node scripts/qa-capture-fixtures.mjs
import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "node:fs";
const url = process.env.SUPABASE_LOCAL_URL ?? "";
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !anon) process.exit(2);
const res = await fetch(`${url}/functions/v1/demo-login`, { method: "POST", headers: { apikey: anon, Authorization: `Bearer ${anon}`, "content-type": "application/json" }, body: JSON.stringify({ persona: "owner" }) });
const body = await res.json();
const db = createClient(url, anon, { auth: { persistSession: false } });
const { data: s } = await db.auth.verifyOtp({ type: "magiclink", token_hash: body.token_hash });
const org = (await db.from("org_members").select("org_id").eq("user_id", s.user.id)).data[0].org_id;
const sub = (await db.rpc("my_subscription", { _org: org })).data;
const ov = (await db.rpc("workspace_overview", { _org: org })).data;
const settings = (await db.from("org_settings").select("*").eq("org_id", org).maybeSingle()).data;
const strip = (o) => JSON.parse(JSON.stringify(o).replaceAll(org, "bbbbbbbb-0000-4000-8000-000000000001").replaceAll(s.user.id, "11111111-2222-4333-8444-555555555555"));
writeFileSync("frontend/e2e/mock-org.json", JSON.stringify({ my_subscription: strip(sub), workspace_overview: strip(ov), org_settings: strip(settings) }, null, 2) + "\n");
console.log("written frontend/e2e/mock-org.json", Object.keys(sub ?? {}), Object.keys(ov ?? {}), Object.keys(settings ?? {}));
