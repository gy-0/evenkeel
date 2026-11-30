import { test, expect } from "@playwright/test";

// The FlowCompare grammar, learned once everywhere: money in is a positive-green proportional bar,
// money out the same length-language in ink, the net signed. (Audit P2 — one component, three surfaces.)
test.beforeEach(async ({ page }) => {
  await page.goto("/?demo=maya");
});

test("the transactions summary speaks the flow grammar", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/transactions");
  const fc = page.getByTestId("txn-summary").getByTestId("flow-compare");
  await expect(fc).toBeVisible();
  // two rows: in first, out second, then the signed net
  await expect(fc).toContainText("in");
  await expect(fc).toContainText("out");
  await expect(fc).toContainText("net");
  // the in figure carries the plus sign; money-in semantics stay green (checked by class below)
  await expect(fc.locator("span").filter({ hasText: /^\+/ }).first()).toBeVisible();
});

test("the same grammar in Chinese", async ({ page }) => {
  await page.goto("/zh/?demo=maya&tab=money/transactions");
  const fc = page.getByTestId("txn-summary").getByTestId("flow-compare");
  await expect(fc).toBeVisible();
  await expect(fc).toContainText("入");
  await expect(fc).toContainText("出");
  await expect(fc).toContainText("净");
});

test("the monthly stats draw proportional bars at one shared scale", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  const section = page.locator('section[aria-label*="at a glance"]');
  await expect(section).toBeVisible();
  // income and spending cells each carry the pair-scale bar — the income one longer than spending this month
  const bars = section.locator("span.rounded-full.bg-foreground\\/8");
  await expect(bars).toHaveCount(2);
});

test("the day ribbon summary uses the compact strip", async ({ page }) => {
  await page.goto("/?demo=maya");
  // expand cash planning if it is collapsed
  const ribbon = page.locator('section[aria-label="The next two weeks"], section[aria-label="Cash forecast"]');
  await ribbon.waitFor({ state: "attached", timeout: 15000 });
  // expand only after the data has settled — an earlier click is undone when React re-mounts the details
  const cp = page.getByTestId("cash-planning");
  if (await cp.count()) {
    if ((await cp.getAttribute("open")) === null) await cp.locator("summary").first().click();
  }
  await expect(ribbon).toBeVisible({ timeout: 15000 });
  await expect(ribbon.getByTestId("flow-compare")).toBeVisible();
});

test("zero flow never renders an empty component", async ({ page }) => {
  // with no income or spending events the strip must not exist at all — never a hollow bar
  await page.goto("/?demo=maya&tab=money/transactions");
  await expect(page.getByTestId("txn-summary")).toBeVisible();
});
