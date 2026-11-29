// Runs the Playwright suite against the ISOLATED stack only (D243): the e2e build and the mocked/real public pages read
// 127.0.0.1:544xx, never the development stack in backend/.env.  node scripts/isolated-stack.mjs run -- node scripts/e2e-iso.mjs [args]
import { spawn } from "node:child_process";
const url = process.env.SUPABASE_LOCAL_URL ?? "";
if (process.env.SALEEM_ISO !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(url)) {
  console.error("e2e-iso: run through `node scripts/isolated-stack.mjs run -- node scripts/e2e-iso.mjs`");
  process.exit(2);
}
const child = spawn("npm", ["--workspace", "frontend", "run", "e2e", "--", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: true,
  // Vite gives process env priority over .env files; rolldown is limited to 2 threads (low commit memory on Windows).
  env: { ...process.env, VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_LOCAL_ANON_KEY, RAYON_NUM_THREADS: "2" },
});
child.on("exit", (code) => process.exit(code ?? 1));
