import { test, expect } from "@playwright/test";

// Sam is the paycheck-to-paycheck household: the demo's fourth persona, added so visitors see the
// product's rescuing side — a cushion that never fills, bills that race the next paycheck.
test("sam's demo loads with his real accounts and a tight month", async ({ page }) => {
  await page.goto("/?demo=sam");
  await expect(page.getByText("Dollar General").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Sample data")).toBeVisible();
  await expect(page.getByText("Institutions")).toBeVisible();
  // the household's negative net worth is honest and visible, not hidden
  await expect(page.locator("text=/Liabilities|Liabilit/").first()).toBeVisible();
});

test("sam's bills show the rent racing the next paycheck", async ({ page }) => {
  await page.goto("/?demo=sam&tab=money/bills");
  await expect(page.getByText("Rivers Edge Apartments").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Subscriptions/).first()).toBeVisible();
});

test("sam's demo renders in Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=sam");
  await expect(page.getByText("Dollar General").first()).toBeVisible({ timeout: 15000 });
});

test("the demo picker offers sam on the landing page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/Sam/).first()).toBeVisible({ timeout: 15000 });
});
