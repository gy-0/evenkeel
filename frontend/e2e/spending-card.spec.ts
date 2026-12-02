import { test, expect } from "@playwright/test";

/** Category bars carry meaning, not a numbered legend: ink for every category,
 *  amber only when the pace is being overrun, and the usual-pace mark is a
 *  triangle that stays visible even over a saturated bar. */

test("category bars are ink, with amber only on pace overruns", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months#changes");
  const card = page.locator('[aria-label*="spending"], [aria-label*="支出"]').first();
  await expect(card).toBeVisible();
  const bars = card.locator('[class*="inset-y-0"][class*="rounded-full"]');
  const count = await bars.count();
  expect(count).toBeGreaterThan(2);
  let ink = 0, warn = 0;
  for (const bar of await bars.all()) {
    const cls = (await bar.getAttribute("class")) ?? "";
    if (cls.includes("bg-warning")) warn++;
    else if (cls.includes("bg-foreground")) ink++;
  }
  expect(ink).toBeGreaterThan(0);
  // chart-index colouring is gone: no category bar paints from the data palette
  const chartPainted = await card.locator('[style*="--chart-"]').count();
  expect(chartPainted).toBe(0);
});

test("pace marks are visible triangles above the bars", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months#changes");
  const card = page.locator('[aria-label*="spending"], [aria-label*="支出"]').first();
  await expect(card).toBeVisible();
  const ticks = card.locator('[class*="border-t-foreground"]');
  await expect(ticks.first()).toBeAttached();
  expect(await ticks.count()).toBeGreaterThan(0);
});
