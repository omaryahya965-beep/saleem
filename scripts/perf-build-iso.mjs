// PERF: production build pointed at the ISOLATED stack, written outside frontend/dist so the shared build is untouched.
//   node scripts/isolated-stack.mjs run -- node scripts/perf-build-iso.mjs <outDir> [bundle-report.json]
//   node scripts/perf-build-iso.mjs --preview <outDir> [port=3300]     (vite preview of that build; no env needed)
// Heavy: hold .iso/heavy.lock (POLISH_CONTRACTS §3). Builds with RAYON_NUM_THREADS=2. Keys are never printed.
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const args = process.argv.slice(2);
if (args[0] === "--preview") {
  const out = path.resolve(args[1] ?? ".iso/perf/dist");
  const port = args[2] ?? "3300";
  const child = spawn("npx", ["vite", "preview", "--outDir", `"${out}"`, "--port", port, "--strictPort"], {
    cwd: "frontend",
    stdio: "inherit",
    shell: true,
  });
  child.on("exit", (code) => process.exit(code ?? 0));
} else {
  const url = process.env.SUPABASE_LOCAL_URL ?? "";
  const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
  if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(url) || !anon) {
    console.error("perf-build-iso: run through `node scripts/isolated-stack.mjs run -- node scripts/perf-build-iso.mjs <outDir>`");
    process.exit(2);
  }
  const out = path.resolve(args[0] ?? ".iso/perf/dist");
  const report = args[1] ? path.resolve(args[1]) : "";
  const env = {
    ...process.env,
    RAYON_NUM_THREADS: "2",
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: anon,
    VITE_DEMO_MODE: "true",
    ...(report ? { SALEEM_BUNDLE_REPORT: report } : {}),
  };
  const b = spawnSync("npx", ["vite", "build", "--outDir", `"${out}"`, "--emptyOutDir"], {
    cwd: "frontend",
    stdio: "inherit",
    shell: true,
    env,
  });
  if (b.status) process.exit(b.status);
  const p = spawnSync("node", ["scripts/prerender.mjs", `"${out}"`], { stdio: "inherit", shell: true, env });
  process.exit(p.status ?? 1);
}
