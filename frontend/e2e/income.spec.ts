import { expect, test } from "@playwright/test";

// Money-in confirmation: every positive transaction explains what it counts as and offers the correction.
// Members persist it (covered in backend/tests/test_income_corrections.py); visitors are invited to sign up.
const BASE = "http://localhost:8765";

test.beforeEach(async ({ page }) => {
  await page.context().clearCookies();
  await page.addInitScript(() => { try { localStorage.clear(); } catch { /* ignore */ } });
});

test("a deposit's sheet explains what it counts as and offers the income correction", async ({ page }) => {
  await page.goto(BASE + "/?demo=maya");
  await expect(page.getByTestId("safe-hero")).toBeVisible({ timeout: 15_000 });
  // Open Activity filtered to income and click the first deposit.
  await page.getByRole("button", { name: "Money" }).first().click();
  await page.getByRole("button", { name: "Transactions" }).first().click();
  await page.getByRole("button", { name: "Income", exact: true }).first().click();
  await page.locator("li button, ul button").filter({ hasText: "+" }).first().click();
  // The sheet shows the money-in section with both answers.
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Money in", { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(sheet.getByText(/filed this as income|isn.?t counted as income/)).toBeVisible();
  await expect(sheet.getByRole("button", { name: /It's income/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /It isn't/ })).toBeVisible();
});

test("the money-in section is honest in Chinese too", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto(BASE + "/?demo=maya");
  await expect(page.getByTestId("safe-hero")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "钱" }).first().click();
  await page.getByRole("button", { name: "交易" }).first().click();
  await page.getByRole("button", { name: "收入", exact: true }).first().click();
  await page.locator("li button, ul button").filter({ hasText: "+" }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("进账", { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(sheet.getByText(/银行把这笔钱记为收入|没有计入收入/)).toBeVisible();
  await expect(sheet.getByRole("button", { name: "这是收入" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "不是收入" })).toBeVisible();
});
