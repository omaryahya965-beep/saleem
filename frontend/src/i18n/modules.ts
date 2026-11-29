// Feature dictionaries (D229). Each module owns one top-level namespace so parallel work never edits the same
// file: web (public website + pricing), rb (rulebooks), me (individual workspace), work (organisation workspace),
// billing (subscriptions), engine (analysis/report wording). Arabic modules ship with the main bundle like ar.json;
// English modules load lazily together with en.json.
import web from "./modules/web.ar.json";
import rb from "./modules/rb.ar.json";
import me from "./modules/me.ar.json";
import work from "./modules/work.ar.json";
import billing from "./modules/billing.ar.json";
import engine from "./modules/engine.ar.json";

export const arModules = { ...web, ...rb, ...me, ...work, ...billing, ...engine };
export type ArModules = typeof web &
  typeof rb &
  typeof me &
  typeof work &
  typeof billing &
  typeof engine;

export async function loadEnModules(): Promise<Record<string, unknown>> {
  const parts = await Promise.all([
    import("./modules/web.en.json"),
    import("./modules/rb.en.json"),
    import("./modules/me.en.json"),
    import("./modules/work.en.json"),
    import("./modules/billing.en.json"),
    import("./modules/engine.en.json"),
  ]);
  return Object.assign({}, ...parts.map((p) => p.default));
}
