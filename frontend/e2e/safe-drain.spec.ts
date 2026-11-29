import { expect, test } from "@playwright/test";

// The safe-to-spend hero reads as one cash bar draining into reservations:
// only what's yours wears the data colour, the set-asides are ink grey,
// and the legend tells you why instead of repeating the big number.
test("the cash bar paints safe in colour and the reservations in ink greys, with why-labels", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-hero")).toBeVisible({ timeout: 15_000 });
  const bar = page.getByTestId("safe-split-bar");
  const spans = bar.locator(":scope > span");
  await expect(spans.first()).toBeVisible();
  const count = await spans.count();
  expect(count).toBeGreaterThanOrEqual(3);
  // first span is the safe segment: the data highlight, not green, not grey
  const safeBg = await spans.first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(safeBg).not.toBe("rgba(0, 0, 0, 0)");
  const chart1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--chart-1").trim());
  const positive = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--positive").trim());
  expect(chart1).not.toBe("");
  expect(safeBg).not.toBe(positive); // money-in green stays out of the bar
  // reservations drain in ink greys: the foreground ink at 45% / 25% / 12% alpha, none in chart colours
  const wantAlpha = [0.45, 0.25, 0.12];
  for (let i = 1; i < count; i++) {
    const bg = await spans.nth(i).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe(chart1);
    expect(bg).not.toBe(positive);
    const m = bg.match(/oklab\([^)]+?\/\s*([\d.]+)\)/) ?? bg.match(/rgba\(\d+,\s*\d+,\s*\d+,\s*([\d.]+)\)/);
    expect(m, `reservation ${i} is an ink grey at partial alpha, got ${bg}`).not.toBeNull();
    expect(parseFloat(m![1])).toBeCloseTo(wantAlpha[i - 1] ?? 0, 2);
  }
  // the bar is thick enough to read at a glance
  const height = await bar.evaluate((el) => el.getBoundingClientRect().height);
  expect(height).toBeGreaterThanOrEqual(14);
  // legend: three reservations, each with its own why, and nothing repeats the safe amount
  const legend = page.getByTestId("safe-hero").locator("[data-legend]");
  await expect(legend).toHaveCount(count - 1);
  const whyTexts = await legend.allInnerTexts();
  expect(whyTexts[0]).toMatch(/Riverside Properties \+ 5 more|Riverside Properties，另 5 笔/);
  expect(whyTexts[1]).toMatch(/25% of income|收入的 25%/);
  expect(whyTexts[2]).toMatch(/months of essentials|个月必需开支/);
  const heroText = await page.getByTestId("safe-hero").innerText();
  expect((heroText.match(/Safe to spend/g) ?? []).length).toBeLessThanOrEqual(1); // only the heading says it
});

test("the breakdown rows wear the same colours as the bar, connecting graphic to arithmetic", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-hero")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("safe-figure").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.locator('[data-part="safe"]')).toBeVisible();
  // each subtraction row carries a small square, and the safe row's square is the data highlight
  for (const key of ["cash", "bills", "tax", "cushion", "safe"]) {
    const square = sheet.locator(`[data-part="${key}"] [class*="rounded-["]`);
    await expect(square).toHaveCount(1);
  }
  const safeSquare = sheet.locator('[data-part="safe"] [class*="rounded-["]');
  const cls = await safeSquare.getAttribute("class");
  expect(cls).toContain("var(--chart-1)");
});
