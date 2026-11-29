import { test as base, expect, type Page } from "@playwright/test";
// @ts-expect-error — plain ESM helper shared with the screenshot scripts
import { installMockAuth, installMockPublic } from "../../scripts/mock-auth.mjs";

type Lang = "ar" | "en";

export const test = base.extend<{
  lang: Lang;
  signedIn: Page;
  consoleErrors: string[];
  slowRequests: void;
}>({
  // QA-1: on failure, attach every request that took more than 5 s or failed, so a timeout says whether the app
  // server (JS chunks) or the backend (REST/RPC) was slow.
  slowRequests: [
    async ({ page }, use, info) => {
      const slow: string[] = [];
      const started = new Map<object, number>();
      page.on("request", (r) => started.set(r, Date.now()));
      page.on("requestfinished", (r) => {
        const ms = Date.now() - (started.get(r) ?? Date.now());
        if (ms > 5000) slow.push(`${ms} ms ${r.method()} ${r.url()}`);
      });
      page.on("requestfailed", (r) =>
        slow.push(`FAILED ${r.failure()?.errorText} ${r.method()} ${r.url()}`),
      );
      await use();
      const now = Date.now();
      for (const [r, t] of started)
        if (now - t > 5000 && !(r as { response(): unknown }).response)
          slow.push(`PENDING ${now - t} ms ${(r as { url(): string }).url()}`);
      if (info.status !== info.expectedStatus && slow.length)
        await info.attach("slow-or-failed-requests", { body: slow.join("\n") });
    },
    { auto: true },
  ],
  // eslint-disable-next-line no-empty-pattern
  lang: async ({}, use, info) =>
    use(((info.project.metadata as { lang?: Lang }).lang ?? "ar") as Lang),
  context: async ({ context, lang }, use) => {
    await context.addInitScript((l) => localStorage.setItem("saleem-lang", l), lang);
    await installMockPublic(context);
    await use(context);
  },
  consoleErrors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await use(errors);
  },
  signedIn: async ({ context, page }, use) => {
    await installMockAuth(context);
    await use(page);
  },
});

/**
 * Waits until the SPA has taken over from the prerendered snapshot. `data-app-ready` is set by main.tsx as soon as the
 * app script runs (no backend call gates it), so a miss means the app JavaScript never executed: a stalled static or
 * dev server (cold Vite dependency optimisation, QA-1), not slow data. It fails at 30 s with that diagnosis instead of
 * silently consuming the whole 60 s test timeout.
 */
export async function appReady(page: Page) {
  await page
    .locator("html[data-app-ready]")
    .waitFor({ state: "attached", timeout: 30_000 })
    .catch(() => {
      throw new Error(
        `appReady: the app script did not run within 30 s on ${page.url()} (server stalled serving JS, not a data problem)`,
      );
    });
}

export const tr = (lang: Lang, ar: string, en: string) => (lang === "ar" ? ar : en);
export { expect };
