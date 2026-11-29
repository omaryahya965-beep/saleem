// Runs the Playwright suite against the ISOLATED stack only (D243): the e2e build and the mocked/real public pages read
// 127.0.0.1:544xx, never the development stack in backend/.env.
//   node scripts/isolated-stack.mjs run -- node scripts/e2e-iso.mjs [playwright args]
// Always ONE worker (low commit memory on Windows; several workers stalled the static server, notes/qa.md QA-1).
// E2E_BASE_URL=http://localhost:3200 reuses an already running, warm server on the isolated stack (no build);
// otherwise playwright.config.ts builds and serves the production bundle with `vite preview` on :4173.
// E2E_OUTPUT (default D:\saleem-shots\qa2\e2e-results when D: exists) keeps traces off the nearly full C: drive.
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
const url = process.env.SUPABASE_LOCAL_URL ?? "";
if (
  process.env.SALEEM_ISO !== "1" ||
  !/^http:\/\/(127\.0\.0\.1|localhost):544\d\d\/?$/.test(url)
) {
  console.error(
    "e2e-iso: run through `node scripts/isolated-stack.mjs run -- node scripts/e2e-iso.mjs`",
  );
  process.exit(2);
}
const args = process.argv
  .slice(2)
  .filter((a) => !/^--workers(=|$)|^-j$/.test(a))
  // spawn(shell: true) hands the line to cmd.exe: quote arguments with spaces or «|» (e.g. -g "a|b").
  .map((a) => (/[\s|&<>^]/.test(a) ? `"${a}"` : a));
const output =
  process.env.E2E_OUTPUT ??
  (existsSync("D:\\") ? "D:\\saleem-shots\\qa2\\e2e-results" : "");
const extra = ["--workers=1", ...(output ? ["--output", output] : [])];
if (process.env.E2E_BASE_URL) extra.push("-c", "playwright.dev.config.ts");
const child = spawn("npx", ["playwright", "test", ...extra, ...args], {
  cwd: "frontend",
  stdio: "inherit",
  shell: true,
  // Vite gives process env priority over .env files; rolldown is limited to 2 threads (low commit memory on Windows).
  env: {
    ...process.env,
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_LOCAL_ANON_KEY,
    RAYON_NUM_THREADS: "2",
  },
});
child.on("exit", (code) => process.exit(code ?? 1));
