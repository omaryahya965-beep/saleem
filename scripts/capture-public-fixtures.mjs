// Captures the PUBLIC catalogue data the signed-out pages read (rulebook, sources, packs, plans, coverage) from the
// isolated stack through the anon API, for the offline e2e mocks (scripts/mock-auth.mjs) used by CI, which runs
// Playwright without a backend. Re-run after a rule or plan migration:
//   node scripts/isolated-stack.mjs run -- node scripts/capture-public-fixtures.mjs
// Only public rows are read (anon key, RLS applies); heavy columns no browser code reads are dropped.
import { writeFileSync } from "node:fs";

const url = (process.env.SUPABASE_LOCAL_URL ?? "").replace(/\/$/, "");
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d$/.test(url))
  throw new Error("run through `node scripts/isolated-stack.mjs run --`: the isolated stack only");
const h = { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json" };
const get = async (path) => {
  const r = await fetch(`${url}/rest/v1/${path}`, { headers: h });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
};
const rpc = async (fn) => {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: "{}" });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  return r.json();
};

const DROP = ["llm_instructions", "source_verification_notes", "source_evidence", "change_reason", "csv_activation_status", "possible_duplicate_of", "deterministic_check"];
const versions = await get("rulebook_versions?select=*&order=created_at");
const active = versions.find((v) => v.is_active);
const rules = (await get(`rules?select=*&rulebook_version_id=eq.${active.id}&order=code`)).map((r) => {
  for (const k of DROP) delete r[k];
  return r;
});
const fixtures = {
  captured_at: new Date().toISOString().slice(0, 10),
  rulebook_versions: versions,
  rules,
  regulatory_sources: await get("regulatory_sources?select=*"),
  rule_packs: await get("rule_packs?select=*"),
  plan_catalog: await rpc("plan_catalog"),
  authority_coverage: await rpc("authority_coverage"),
};
const out = new URL("../frontend/e2e/public-fixtures.json", import.meta.url);
writeFileSync(out, JSON.stringify(fixtures) + "\n");
console.log(`rulebook_versions ${versions.length}, rules ${rules.length}, sources ${fixtures.regulatory_sources.length}, packs ${fixtures.rule_packs.length}, plans ${fixtures.plan_catalog.length}, coverage ${fixtures.authority_coverage.length}`);
