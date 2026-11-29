import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // D244: bounded parallelism. The default (one jsdom fork per core, 19 on a 20-core machine) exhausted Windows
    // commit memory and crashed `npm test`. Override with VITEST_MAX_WORKERS or --maxWorkers.
    maxWorkers: Number(process.env["VITEST_MAX_WORKERS"]) || 2,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
