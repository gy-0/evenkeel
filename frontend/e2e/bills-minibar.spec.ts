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
  // Which days are heavy depends on the day you look; every day of $200 or more must say its amount.
  await page.goto("/?demo=maya&tab=money/bills");
  const cells = page.locator('section[aria-label*="30"] button[title*="$"]');
  await expect(cells.first()).toBeVisible();
  let heavy = 0;
  for (const cell of await cells.all()) {
    const dollars = Number((await cell.getAttribute("title"))!.split("$")[1].replace(/,/g, ""));
    if (dollars < 200) continue;
    heavy++;
    await expect(cell).toContainText(/\$\d+(\.\d)?k|\$\d{3}/);
  }
  expect(heavy).toBeGreaterThan(0);
});
