import { expect, test, tr } from "./fixtures";

// D249 (FE): the organisation home replaced the legacy checks list. Its role counters filter the «needs your
// attention» list (local state; the old `?status=` URL filter belonged to the removed list). The mocked user owns
// the organisation, so the manager counters apply: unassigned, overdue, escalated, awaiting decision.
test("organisation home: role counters filter the attention list", async ({ signedIn: page }) => {
  const ORG = "bbbbbbbb-0000-4000-8000-000000000001";
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const row = (id: string, title: string, extra: Record<string, unknown>) => ({
    id,
    title,
    review_status: "pending_review",
    assigned_reviewer_id: null,
    owner_id: "22222222-0000-4000-8000-000000000002",
    escalated_to: null,
    deadline_at: null,
    submitted_at: ago(2),
    first_decision_at: null,
    updated_at: ago(1),
    ...extra,
  });
  const rows = [
    row("eeeeeeee-0000-4000-8000-000000000001", "مراجعة عطر العود", {}),
    row("eeeeeeee-0000-4000-8000-000000000002", "تغريدة إطلاق التطبيق", {
      review_status: "escalated",
      assigned_reviewer_id: "22222222-0000-4000-8000-000000000003",
    }),
    row("eeeeeeee-0000-4000-8000-000000000003", "بوستر عرض اليوم الوطني", {
      review_status: "approved",
      first_decision_at: ago(1),
    }),
  ];
  await page.context().route("**/rest/v1/promotions**", (route) => {
    const u = new URL(route.request().url());
    if (
      route.request().method() === "GET" &&
      u.searchParams.get("org_id") === `eq.${ORG}` &&
      u.searchParams.get("select")?.includes("assigned_reviewer_id")
    )
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(rows),
      });
    return route.fallback();
  });
  await page.goto("/dashboard");
  await expect(page.getByTestId("role-home")).toBeVisible();
  const list = page.getByTestId("agenda-list");
  await expect(list.getByText("مراجعة عطر العود")).toBeVisible();
  await expect(list.getByText("تغريدة إطلاق التطبيق")).toBeVisible();
  // A decided advertisement never needs attention.
  await expect(list.getByText("بوستر عرض اليوم الوطني")).toHaveCount(0);
  await expect(page.getByTestId("agenda-filter-escalated")).toContainText("1");
  await page.getByTestId("agenda-filter-escalated").click();
  await expect(page.getByTestId("agenda-filter-escalated")).toHaveAttribute("aria-pressed", "true");
  await expect(list.getByText("تغريدة إطلاق التطبيق")).toBeVisible();
  await expect(list.getByText("مراجعة عطر العود")).toHaveCount(0);
  await page.getByTestId("agenda-filter-escalated").click();
  await expect(list.getByText("مراجعة عطر العود")).toBeVisible();
});

// V2 upgrade §7 (D179, D249): a three-step wizard; each step validates before moving on, the file is kept.
test("new advertisement wizard validates content, then consent before starting", async ({
  signedIn: page,
  lang,
}) => {
  await page.goto("/new");
  // D249 (FLOW): three steps — content → details → review — with one visible «next» action (desktop or phone bar).
  const next = page.locator("[data-testid=wizard-next]:visible");
  const steps = page.getByTestId("wizard-steps");
  await expect(next).toHaveText(tr(lang, "التالي: التفاصيل", "Next: details"));
  await next.click();
  await expect(page.getByRole("alert")).toContainText(
    tr(lang, "اختر ملفاً للفحص.", "Choose a file to check."),
  );
  // Text-only content swaps the dropzone for a text field.
  await page.getByRole("radio", { name: tr(lang, "نص فقط", "Text only") }).click();
  await page.getByLabel(tr(lang, "نص المنشور", "Post text")).fill("عرض خاص على كريم ندى");
  await next.click();
  // Step 2 (details) blocks until a publication channel is chosen (one representation of the platform).
  await expect(next).toHaveText(tr(lang, "التالي: المراجعة", "Next: review"));
  await expect(steps.locator("[aria-current=step]")).toHaveCount(1);
  await next.click();
  await expect(page.getByRole("alert")).toContainText(
    tr(lang, "اختر قناة نشر واحدة على الأقل.", "Choose at least one publication channel."),
  );
  await page.getByRole("checkbox", { name: /سناب|Snapchat/ }).check();
  await next.click();
  await expect(page.getByTestId("review-summary")).toBeVisible();
  // Desktop and mobile each render one visible primary action.
  await page.locator("[data-testid=start-analysis]:visible").click();
  await expect(page.getByRole("alert")).toContainText(
    tr(lang, "يجب الموافقة للمتابعة.", "Please confirm to continue."),
  );
});

test("live processing view shows real backend progress", async ({ signedIn: page, lang }) => {
  await page.goto("/checks/aaaaaaaa-0000-4000-8000-000000000001");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "55");
  await expect(
    page.getByText(tr(lang, "تحليل المشاهد والسياق", "Analyze visuals and context")),
  ).toBeVisible();
});

test("failed check explains the reason and offers retry", async ({ signedIn: page, lang }) => {
  await page.goto("/checks/aaaaaaaa-0000-4000-8000-000000000005");
  await expect(
    page.getByText(tr(lang, "تعذّر إكمال الفحص", "We couldn't finish this check")),
  ).toBeVisible();
  await expect(page.getByText("لا يحتوي على مسار صوتي")).toBeVisible();
  await expect(
    page.getByRole("button", { name: tr(lang, "أعد المحاولة", "Try again") }),
  ).toBeVisible();
});

test("app navigation lives in the sidebar/drawer; the account menu stays small", async ({
  signedIn: page,
  lang,
}) => {
  await page.goto("/dashboard");
  const mobile = (page.viewportSize()?.width ?? 1440) < 768;
  if (mobile) {
    await page.getByTestId("nav-menu").click();
    await expect(page.getByRole("dialog").getByTestId("nav-rules")).toBeVisible();
    await page.keyboard.press("Escape");
  } else {
    const sidebar = page.getByTestId("app-sidebar");
    await expect(sidebar.getByTestId("nav-dashboard")).toHaveAttribute("aria-current", "page");
    await expect(sidebar.getByTestId("nav-rules")).toBeVisible();
  }
  await page.getByTestId("account-menu").click();
  const items = page.getByTestId("account-menu-content").getByRole("menuitem");
  // Personal settings, terms, sign out (+ workspace switcher entries only with several workspaces).
  await expect(items).toHaveCount(3);
  await expect(items.last()).toHaveText(tr(lang, "تسجيل الخروج", "Sign out"));
});

// D249 (REG): deep links work inside the organisation rulebook too; company (INT-*) codes stay private (a notice
// with the way to the company-rules page for those allowed, never the public rule view).
test("rule deep link inside the organisation workspace", async ({ signedIn: page }) => {
  await page.goto("/rules/MAW-01");
  await expect(page.getByTestId("rule-detail")).toContainText("MAW-01");
  await expect(page.getByTestId("rule-reference")).toBeVisible();
  await page.goto("/rules/INT-001");
  await expect(page.getByTestId("rule-company")).toBeVisible();
  await page.goto("/rules/NOPE-404");
  await expect(page.getByTestId("rule-not-found")).toBeVisible();
});
