import { test, expect } from "@playwright/test";

/** Audit item 7: the arc doesn't just show where utilization is — it marks where to aim.
 *  A household above the best band gets the target beacon at 10% with the pay-down amount;
 *  a household already under 10% has nothing to aim for. The beacon is ink — paying down
 *  is money out; green belongs to money in. */

test("above the best band: the target beacon and its pay-down label appear", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan/track");
  await expect(page.getByTestId("util-target-dot")).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("util-target-label")).toContainText(/还 \$\d|pay \$\d/);
});

test("already in the best band or no target: no beacon", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/track");
  await expect(page.getByTestId("utilization-arc")).toBeVisible({ timeout: 20000 });
  expect(await page.getByTestId("util-target-dot").count()).toBe(0);
});
