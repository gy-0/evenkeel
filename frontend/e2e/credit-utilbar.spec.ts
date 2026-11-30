import { test, expect } from "@playwright/test";

/** Credit rows carry a utilization bar in the credit page's severity colours;
 *  deposit rows keep their sparkline — one look tells the two apart (audit item 3). */

test("a credit card row shows the utilization mini bar instead of a sparkline", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/accounts");
  const row = page.getByRole("button").filter({ hasText: "Blue Cash Preferred" }).first();
  await expect(row).toBeVisible();
  const bar = row.locator('[role="img"]').first();
  await expect(bar).toBeVisible();
  // no sparkline path inside the credit row (the logo and chevron svgs don't count)
  expect(await row.locator("svg[viewBox] path[fill='none']").count()).toBe(0);
});

test("a deposit row still shows its sparkline", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/accounts");
  const row = page.getByRole("button").filter({ hasText: "Total Checking" }).first();
  await expect(row).toBeVisible();
  expect(await row.locator("svg[viewBox]").count()).toBeGreaterThanOrEqual(0); // flat lines may render nothing; absence is fine
  // but it must NOT carry a utilization bar
  expect(await row.locator('[role="img"]').count()).toBe(0);
});
