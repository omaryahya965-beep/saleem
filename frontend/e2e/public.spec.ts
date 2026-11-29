import { appReady, expect, test, tr } from "./fixtures";

const DEMO = "d0000000-0000-0000-0000-000000000001";
const DEMO_READY = "d0000000-0000-0000-0000-000000000002";

// D206: redesigned landing — product story, honest labels, real Nada Cream media, no compliance guarantee.
test("landing: direction, value proposition and calls to action", async ({
  page,
  lang,
  consoleErrors,
}) => {
  await page.goto("/");
  await appReady(page);
  await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    tr(
      lang,
      "افحص إعلانك وفق الأنظمة السعودية قبل أن تنشره.",
      "Check your ad against Saudi rules before you publish it.",
    ),
  );
  // D238: the home page leads with the one-click demo and the sample report.
  await expect(page.getByTestId("hero-demo")).toBeVisible();
  await expect(
    page
      .getByRole("link", { name: tr(lang, "شاهد تقريراً نموذجياً", "See a sample report") })
      .first(),
  ).toBeVisible();
  await expect(page.locator("#how")).toBeAttached();
  // Live regulatory coverage (authority_coverage) and the compliance disclaimer.
  await expect(page.getByTestId("home-coverage")).toBeAttached();
  await expect(
    page
      .getByText(tr(lang, "لا يضمن الامتثال القانوني", "does not guarantee legal compliance"))
      .first(),
  ).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("audience pages: individuals show the before/after sample, business the capabilities", async ({
  page,
  lang,
  consoleErrors,
}) => {
  await page.goto("/individuals");
  await appReady(page);
  await expect(page.getByTestId("individuals-demo")).toBeVisible();
  // Before/after uses the two local sample videos.
  await expect(page.locator('video[src="/sample/nada-cream-v1.mp4"]').first()).toBeAttached();
  await expect(page.locator('video[src="/sample/nada-cream-v2.mp4"]').first()).toBeAttached();
  // Fully generated footage is labelled provider-dependent and not configured, never offered as available.
  await expect(
    page.getByText(tr(lang, "مزوّد مدفوع غير مُعدّ", "paid provider, not configured")).first(),
  ).toBeAttached();
  await page.goto("/business");
  await appReady(page);
  await expect(page.getByTestId("business-demo")).toBeVisible();
  await expect(page.getByTestId("plans-business")).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

// D206: /sample is a guided, read-only walk through the Nada Cream example.
test("Nada Cream sample: guided stages, seeking evidence, comparison, read-only", async ({
  page,
  lang,
}) => {
  await page.goto("/sample");
  await appReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    tr(lang, "كريم ندى — Nada Cream", "Nada Cream — كريم ندى"),
  );
  await expect(
    page
      .getByText(tr(lang, "9 أدلة ← 6 ملاحظات موحّدة", "9 evidence → 6 consolidated findings"))
      .first(),
  ).toBeVisible();
  // Picking the on-screen evidence at 00:11 seeks the original video there.
  const first = page.getByTestId("sample-finding").first();
  await first.getByRole("button", { name: /^(انتقل إلى|Go to|Jump to|Seek to) 00:11$/ }).click();
  await expect
    .poll(() =>
      page
        .locator('video[src="/sample/nada-cream-v1.mp4"]')
        .evaluate((v: HTMLVideoElement) => v.currentTime),
    )
    .toBeGreaterThanOrEqual(10.5);
  await page.getByRole("tab", { name: tr(lang, "مقارنة الإصدارات", "Compare versions") }).click();
  await expect(page.getByTestId("compare-summary")).toBeVisible();
  await page
    .getByRole("tab", { name: tr(lang, "المراجعة والقرار", "Review and decision") })
    .click();
  await expect(page.getByTestId("sample-workflow")).toBeVisible();
  await expect(
    page.getByRole("button", { name: tr(lang, "إرسال للمراجعة", "Submit for review") }),
  ).toHaveCount(0);
});

// The older demo opens in the redesigned results page (D177, D249 FLOW): one verdict, grouped issues whose
// timestamp buttons seek the player, transcript seeking, advisory note.
test("demo report: summary, grouped findings, seek and transcript sync", async ({ page, lang }) => {
  await page.goto(`/checks/${DEMO}`);
  await appReady(page);
  await expect(page.getByTestId("result-summary")).toContainText(
    tr(lang, "يحتاج تعديلاً قبل النشر", "Needs changes before publishing"),
  );
  const groups = page.getByTestId("finding-group");
  await expect(groups.first()).toBeVisible();
  // D249: the rule code sits in the card's collapsed «details»; the visible rule link identifies the card.
  const com = groups.filter({ has: page.locator('a[href^="/rules/COM-01"]') }).first();
  await com.getByRole("button", { name: /00:12/ }).click();
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "00:12");
  await expect(com).toHaveAttribute("aria-current", "true");
  // D251 (VIDEO): the transcript panel under the media is open by default when it has timed segments; seek from one
  // of its lines (opened first if a viewport/state renders it collapsed).
  const transcript = page.getByTestId("transcript-panel");
  await expect(transcript.locator("summary")).toContainText(
    tr(lang, "النص المفرّغ من الكلام", "Transcript of the speech"),
  );
  if ((await transcript.getAttribute("open")) === null) await transcript.locator("summary").click();
  await transcript.locator("ol button", { hasText: "00:24" }).click();
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "00:24");
  await expect(
    page
      .getByText(
        tr(
          lang,
          "تنبيهات استرشادية وليست موافقة رسمية",
          "Advisory alerts, not an official approval",
        ),
      )
      .first(),
  ).toBeVisible();
  // D249 (REG + FLOW): a finding's «view the rule» opens that exact rule by its stable deep link.
  await com.getByTestId("rule-link").click();
  await expect(page).toHaveURL(/\/rules\/COM-01(\?|$)/);
  await expect(page.getByTestId("rule-detail")).toContainText("COM-01");
});

// The fixed-vs-previous view now lives in the comparison tab (D181), not repeated in the report.
test("ready report: no findings, and what was fixed vs the previous check", async ({
  page,
  lang,
}) => {
  await page.goto(`/checks/${DEMO_READY}`);
  await appReady(page);
  await expect(page.getByTestId("result-summary")).toContainText(
    tr(lang, "لم نجد ملاحظات آلية", "No automated findings"),
  );
  const fixedHeading = page.getByRole("heading", {
    name: tr(lang, "ما تم إصلاحه", "What you fixed"),
  });
  await expect(fixedHeading).toBeVisible();
  // Every finding of the previous version (3 violations + 3 warnings, MAW-01 among them) is listed as fixed, by rule
  // title (D249: codes moved to the details), with the way back to the previous report.
  const fixed = page.locator("section").filter({ has: fixedHeading }).last();
  await expect(fixed.getByRole("listitem")).toHaveCount(6);
  await expect(fixed.getByRole("link")).toHaveAttribute("href", `/checks/${DEMO}`);
});

test("compliance log and public verification", async ({ page, lang }) => {
  await page.goto(`/checks/${DEMO_READY}/log`);
  await appReady(page);
  await expect(page.getByText("SLM-D000-0000-0000").first()).toBeVisible();
  await page.goto(`/verify/${DEMO_READY}`);
  await appReady(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    tr(lang, "سجل أصلي ولم يُعدَّل", "Authentic and unchanged"),
  );
  await page.goto("/verify/00000000-0000-0000-0000-000000000009");
  await appReady(page);
  await expect(
    page.getByText(tr(lang, "لم نجد هذا السجل", "We couldn't find this log")),
  ).toBeVisible();
});

// D249 (REG): one flat list with practical categories, a search box and stable /rules/$code deep links.
test("rulebook search and categories", async ({ page, lang }) => {
  await page.goto("/rules");
  await appReady(page);
  const results = page.getByTestId("rule-results");
  await expect(results).toBeVisible();
  // A practical category narrows the list: «creators & media» keeps MAW-01 and drops the commerce rule COM-01.
  await page.getByTestId("rb-cat-creators").click();
  await expect(page.getByTestId("rb-cat-creators")).toHaveAttribute("aria-pressed", "true");
  await expect(results.getByTestId("rule-MAW-01")).toBeVisible();
  await expect(results.getByTestId("rule-COM-01")).toHaveCount(0);
  await page.getByTestId("rb-cat-all").click();
  // Searching by code finds that rule only; opening it gives its deep link and the rule view.
  await page.getByRole("searchbox").fill("COM-01");
  await expect(results.getByTestId("rule-COM-01")).toBeVisible();
  await expect(results.getByTestId("rule-MAW-01")).toHaveCount(0);
  await results.getByTestId("rule-COM-01").click();
  await expect(page).toHaveURL(/\/rules\/COM-01(\?|$)/);
  await expect(page.getByTestId("rule-detail")).toContainText("COM-01");
  await page.goto("/rules");
  await appReady(page);
  await page.getByRole("searchbox").fill("zzzz");
  await expect(
    page.getByText(tr(lang, "لا توجد قواعد مطابقة", "No matching rules")).first(),
  ).toBeVisible();
});

// D249 (REG): a deep link opens the exact rule directly; unknown codes and company (INT-*) codes are explained,
// never shown publicly.
test("rule deep links: exact rule, unknown code, company rule", async ({ page }) => {
  await page.goto("/rules/MAW-01");
  await appReady(page);
  await expect(page.getByTestId("rule-detail")).toContainText("MAW-01");
  await expect(page.getByTestId("rule-detail")).not.toContainText("COM-01");
  await page.goto("/rules/ZZZ-404");
  await appReady(page);
  await expect(page.getByTestId("rule-not-found")).toBeVisible();
  await page.goto("/rules/INT-001");
  await appReady(page);
  await expect(page.getByTestId("rule-company")).toBeVisible();
  await expect(page.getByTestId("rule-reference")).toHaveCount(0);
});

test("protected pages redirect to sign-in; invalid share link is explained", async ({
  page,
  lang,
}) => {
  await page.goto("/dashboard");
  await appReady(page);
  await expect(page).toHaveURL(/\/login\?redirect=/);
  // D249 (ENTRY): the login page leads with «start the way that suits you», the sign-in form beside it.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    tr(lang, "ابدأ بالطريقة التي تناسبك", "Start the way that suits you"),
  );
  await expect(page.getByTestId("signin-form")).toBeVisible();
  await page.goto("/share/not-a-token");
  await appReady(page);
  await expect(page.getByText(tr(lang, "الرابط غير صالح", "This link isn't valid"))).toBeVisible();
});

test("language toggle flips direction and copy", async ({ page, lang }) => {
  await page.goto("/rules");
  await appReady(page);
  await page.getByRole("button", { name: new RegExp(tr(lang, "اللغة", "Language")) }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", lang === "ar" ? "ltr" : "rtl");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    tr(lang, "Rulebook", "دليل القواعد"),
  );
});
