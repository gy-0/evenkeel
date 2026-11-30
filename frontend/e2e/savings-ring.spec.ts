import { test, expect } from "@playwright/test";

/** The savings rate is the month's verdict: it carries a progress ring and reads as
 *  "of every $100 that came in, $x stayed" — the per-hundred anchor the audit asked for. */

test("a positive savings rate shows its ring and the per-hundred caption", async ({ page }) => {
  await page.goto("/?demo=maya&tab=review");
  const cell = page.locator("dl div").filter({ hasText: /储蓄率|Savings rate/ }).first();
  await expect(cell).toBeVisible({ timeout: 15000 });
  await expect(cell.locator("svg circle")).toHaveCount(2);          // track + fill
  await expect(cell).toContainText(/每进账 \$100 留下 \$\d+|every \$100 that came in, \$\d+ stayed/);
});
