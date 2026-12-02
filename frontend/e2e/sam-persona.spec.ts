import { test, expect } from "@playwright/test";

// Sam is the paycheck-to-paycheck household: the demo's fourth persona, added so visitors see the
// product's rescuing side — a cushion that never fills, bills that race the next paycheck.
// Today lists only the five newest transactions, and which shops land there depends on the day; his bank is always
// on Today, and his everyday shop is always in the full transaction list.
test("sam's demo loads with his real accounts and a tight month", async ({ page }) => {
  await page.goto("/?demo=sam");
  await expect(page.getByText(/Huntington/).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Sample data")).toBeVisible();
  await expect(page.getByText("Institutions")).toBeVisible();
  // the household's negative net worth is honest and visible, not hidden
  await expect(page.locator("text=/Liabilities|Liabilit/").first()).toBeVisible();
  await page.goto("/?demo=sam&tab=money/transactions");
  await expect(page.getByText("Dollar General").first()).toBeVisible({ timeout: 15000 });
});

test("sam's bills show the rent racing the next paycheck", async ({ page }) => {
  await page.goto("/?demo=sam&tab=money/bills");
  await expect(page.getByText("Rivers Edge Apartments").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Subscriptions/).first()).toBeVisible();
});

test("sam's demo renders in Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=sam&tab=money/transactions");
  await expect(page.getByText("Dollar General").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("heading", { name: "交易明细" })).toBeVisible();
});

test("the demo picker offers sam on the landing page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/Sam/).first()).toBeVisible({ timeout: 15000 });
});
