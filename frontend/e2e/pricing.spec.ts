import { appReady, expect, test } from "./fixtures";

// Owner redesign §8 (ENTRY, D249): the free plan leads to the login / individual demo entry, paid plans to the paid
// path that keeps the chosen plan (signed out: sign-up with ?plan=, then the order summary; signed in: /billing with
// the order summary), Enterprise to the contract panel. Plans come from the real plan catalogue (isolated stack).
test("pricing CTAs: free → demo entry, paid → plan sign-up, enterprise → contact", async ({
  page,
}) => {
  await page.goto("/pricing");
  await appReady(page);
  await expect(page.getByTestId("plan-cta-free")).toBeVisible();
  await page.getByTestId("plan-cta-free").click();
  await expect(page).toHaveURL(/\/login\?demo=individual/);

  await page.goto("/pricing");
  await appReady(page);
  await page.getByTestId("plan-cta-creator").click();
  await expect(page).toHaveURL(/\/signup\?.*plan=creator/);
  await expect(page).toHaveURL(/interval=month/);
  // The sign-up page keeps the plan: plan summary instead of the demo picker.
  await expect(page.getByTestId("entry-plan")).toBeVisible();

  // Yearly is carried through as well.
  await page.goto("/pricing");
  await appReady(page);
  await page.getByTestId("pricing-interval-year").click();
  await page.getByTestId("plan-cta-creator_pro").click();
  await expect(page).toHaveURL(/\/signup\?.*plan=creator_pro/);
  await expect(page).toHaveURL(/interval=year/);

  await page.goto("/pricing");
  await appReady(page);
  await page.getByTestId("pricing-tab-business").click();
  await page.getByTestId("plan-cta-team").click();
  await expect(page).toHaveURL(/\/signup\?.*plan=team/);
  await expect(page).toHaveURL(/intent=business/);

  await page.goto("/pricing");
  await appReady(page);
  await page.getByTestId("pricing-tab-business").click();
  await page.getByTestId("plan-cta-enterprise").click();
  await expect(page).toHaveURL(/\/pricing\?audience=business#enterprise/);
  await expect(page.getByTestId("pricing-enterprise")).toBeInViewport();
});

test("pricing CTA when signed in goes straight to the order summary", async ({
  signedIn: page,
}) => {
  await page.goto("/pricing");
  await appReady(page);
  await page.getByTestId("plan-cta-creator").click();
  await expect(page).toHaveURL(/\/billing\?.*plan=creator/);
});
