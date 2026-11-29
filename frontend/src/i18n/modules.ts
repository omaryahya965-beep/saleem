// Feature dictionaries (D229). Each module owns one top-level namespace so parallel work never edits the same
// file: web (public website + pricing), rb (rulebooks), me (individual workspace), work (organisation workspace),
// billing (subscriptions), engine (analysis/report wording), flow (new-ad flow and results page, D249).
// PERF (after D249): the Arabic modules the public pages and /login use (web, rb, work, billing) ship with the main
// bundle; the signed-in-only ones (me, engine, flow) load with the app half of ar.json (see ./split.ts and
// loadAppDictionary in ./index.tsx). English modules load lazily together with en.json.
import web from "./modules/web.ar.json";
import rb from "./modules/rb.ar.json";
import me from "./modules/me.ar.json";
import work from "./modules/work.ar.json";
import billing from "./modules/billing.ar.json";
import engine from "./modules/engine.ar.json";
import flow from "./modules/flow.ar.json";

/** Every Arabic module (tests and tools; the app itself uses the eager/app split below, so this is tree-shaken). */
export const arModules = { ...web, ...rb, ...me, ...work, ...billing, ...engine, ...flow };
export type ArModules = typeof web &
  typeof rb &
  typeof me &
  typeof work &
  typeof billing &
  typeof engine &
  typeof flow;

/** Arabic modules needed by the public pages, shipped with the main bundle. */
export const arEagerModules = { ...web, ...rb, ...work, ...billing };

/** Arabic modules only the signed-in app uses. */
export async function loadArAppModules(): Promise<Record<string, unknown>> {
  const parts = await Promise.all([
    import("./modules/me.ar.json"),
    import("./modules/engine.ar.json"),
    import("./modules/flow.ar.json"),
  ]);
  return Object.assign({}, ...parts.map((p) => p.default));
}

export async function loadEnModules(): Promise<Record<string, unknown>> {
  const parts = await Promise.all([
    import("./modules/web.en.json"),
    import("./modules/rb.en.json"),
    import("./modules/me.en.json"),
    import("./modules/work.en.json"),
    import("./modules/billing.en.json"),
    import("./modules/engine.en.json"),
    import("./modules/flow.en.json"),
  ]);
  return Object.assign({}, ...parts.map((p) => p.default));
}
