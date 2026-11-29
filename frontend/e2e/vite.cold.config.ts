import { mergeConfig } from "vite";
import base from "../vite.config";

// QA-1 reproduction: a Vite dev server with its OWN dependency-optimiser cache (E2E_VITE_CACHE_DIR, default
// node_modules/.vite-e2e-cold), so a cold start never disturbs the cache of the shared preview server on :3200.
//   npx vite --config e2e/vite.cold.config.ts --port 3210 --strictPort   (from frontend/, isolated-stack env)
export default mergeConfig(base, {
  cacheDir: process.env["E2E_VITE_CACHE_DIR"] ?? "node_modules/.vite-e2e-cold",
});
