// Runs the Vite dev server against the ISOLATED stack only (D229). Usage, from the repo root:
//   node scripts/isolated-stack.mjs run -- node scripts/vite-iso.mjs [port]
// isolated-stack.mjs refuses anything but 127.0.0.1:544xx and passes the keys in the environment (never printed).
import { spawn } from "node:child_process";

const url = process.env.SUPABASE_LOCAL_URL ?? "";
const anon = process.env.SUPABASE_LOCAL_ANON_KEY ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(url) || !anon) {
  console.error("vite-iso: run through `node scripts/isolated-stack.mjs run -- node scripts/vite-iso.mjs`");
  process.exit(2);
}
const port = process.argv[2] ?? "3200";
const child = spawn("npx", ["vite", "--port", port, "--strictPort"], {
  cwd: "frontend",
  stdio: "inherit",
  shell: true,
  env: { ...process.env, VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: anon, VITE_DEMO_MODE: process.env.VITE_DEMO_MODE ?? "true" },
});
child.on("exit", (code) => process.exit(code ?? 0));
