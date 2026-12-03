import { test, expect } from "@playwright/test";

/** The account sheet: the balance figure owns its row, the chart reads full-width below it,
 *  and the chart tooltip never appears before the visitor actually hovers the chart. */

test("the account sheet stacks the figure over a full-width chart with no overlapping", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/accounts");
  await page.getByRole("button", { name: /Total Checking/ }).first().click();
  const sheet = page.getByRole("dialog");
  const fig = sheet.locator(".hero-metric").first();   // the sheet's own figure, not the page's net worth behind it
  await expect(fig).toBeVisible();
  const chart = sheet.locator(".recharts-wrapper").first();
  await expect(chart).toBeVisible();
  const fb = (await fig.boundingBox())!;
  const cb = (await chart.boundingBox())!;
  // vertical separation: the chart starts below the figure's bottom edge
  expect(cb.y).toBeGreaterThan(fb.y + fb.height - 4);
  // and the chart spans nearly the sheet's width rather than a squeezed 200px column
  expect(cb.width).toBeGreaterThan(260);
});

test("the chart tooltip stays hidden until the pointer actually moves over the chart", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/accounts");
  await page.getByRole("button", { name: /Total Checking/ }).first().click();
  const chart = page.locator(".recharts-wrapper").first();
  await expect(chart).toBeVisible();
  // no tooltip just from opening the sheet — the click point often lands inside the chart
  await expect(page.locator(".recharts-tooltip-wrapper")).toBeHidden();
  // hovering the chart wakes the tooltip
  const bb = (await chart.boundingBox())!;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2, { steps: 3 });
  await expect(page.locator(".recharts-tooltip-wrapper")).toBeVisible();
});
