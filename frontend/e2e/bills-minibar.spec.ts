import { test, expect } from "@playwright/test";

/** The bill calendar's marks scale with what the day actually charges:
 *  rent towers, small bills stay small — the uniform dots hid exactly that. */

test("bill calendar bars are proportional to the day's total", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/bills");
  const bars = page.locator('section[aria-label*="30"] button span[aria-hidden="true"]');
  await expect(bars.first()).toBeVisible();
  const heights: number[] = [];
  for (const bar of await bars.all()) {
    const bb = await bar.boundingBox();
    if (bb) heights.push(bb.height);
  }
  expect(heights.length).toBeGreaterThan(3);
  const max = Math.max(...heights);
  const min = Math.min(...heights);
  expect(max).toBeGreaterThanOrEqual(14);   // rent day towers near the 16px cap
  expect(min).toBeLessThanOrEqual(6);       // small bills stay small
  expect(max).toBeGreaterThan(min * 2);     // proportionality is visible, not noise
});

test("heavy days carry their compressed amount inside the cell", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/bills");
  const cell = page.locator('section[aria-label*="30"] button').filter({ hasText: /\$1\.9k|\$1\.8k/ });
  await expect(cell.first()).toBeVisible();
});
