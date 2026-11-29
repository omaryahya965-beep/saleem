import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Same suite against an ALREADY RUNNING server (e.g. a Vite dev server on the isolated stack), no build:
//   E2E_BASE_URL=http://localhost:3210 npx playwright test -c playwright.dev.config.ts
// Prefer the default config (production build + vite preview) for verdicts: a dev server transforms modules and
// discovers dependencies on first use, so the first test to open a route pays that cost (see notes/qa.md, QA-1).
const baseURL = process.env["E2E_BASE_URL"];
if (!baseURL) throw new Error("set E2E_BASE_URL to the running server");

export default defineConfig({
  ...base,
  use: { ...base.use, baseURL },
  webServer: undefined,
});
