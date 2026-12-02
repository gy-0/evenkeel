import { expect, test } from "@playwright/test";

// The safe-to-spend hero reads as one cash strip with sleeves sliding over what is spoken for:
// only the bare end wears the data colour, the sleeves are ink grey,
// and the legend tells you why instead of repeating the big number.
test("the cash sleeve covers the spoken-for in ink greys and leaves the bare end in colour, with why-labels", async ({ page }) => {
  // The bills due before the next paycheck change with the day: read them from the server.
  let bills: { merchant: string; cents: number }[] = [];
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    bills = d.cash.safe.bills;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-hero")).toBeVisible({ timeout: 15_000 });
  const sleeve = page.getByTestId("cash-sleeve");
  const covers = sleeve.locator("button[data-cover]");
  await expect(covers.first()).toBeVisible();
  const count = await covers.count();
  expect(count).toBeGreaterThanOrEqual(2);
  const chart1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--chart-1").trim());
  const positive = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--positive").trim());
  expect(chart1).not.toBe("");
  // sleeves drain in ink greys: foreground ink at 45% / 25% / 12% alpha, in sleeve order, never chart colours
  const wantAlpha = [0.45, 0.25, 0.12];
  for (let i = 0; i < count; i++) {
    const bg = await covers.nth(i).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).not.toBe(chart1);
    expect(bg).not.toBe(positive);
    const m = bg.match(/oklab\([^)]+?\/\s*([\d.]+)\)/) ?? bg.match(/rgba\(\d+,\s*\d+,\s*\d+,\s*([\d.]+)\)/);
    expect(m, `sleeve ${i} is an ink grey at partial alpha, got ${bg}`).not.toBeNull();
    expect(parseFloat(m![1])).toBeCloseTo(wantAlpha[i] ?? 0, 2);
  }
  // the strip is a real sleeve: 56px tall, and the bare end carries the data colour, never money-in green
  const height = await sleeve.evaluate((el) => el.getBoundingClientRect().height);
  expect(height).toBeGreaterThanOrEqual(50);
  const bareBg = await sleeve.getByTestId("cash-sleeve-safe").evaluate((el) => getComputedStyle(el).backgroundColor);
  const bareChroma = (() => { const lch = /oklch\(([\d.]+) ([\d.]+)/.exec(bareBg); if (lch) return Number(lch[2]); const lab = /oklab\(([\d.]+) (-?[\d.]+) (-?[\d.]+)/.exec(bareBg); return lab ? Math.hypot(Number(lab[2]), Number(lab[3])) : NaN; })();
  expect(bareChroma).toBeGreaterThan(0.04);
  expect(bareBg).not.toBe(positive);
  // legend: three reservations, each with its own why, and nothing repeats the safe amount
  const legend = page.getByTestId("safe-hero").locator("[data-legend]");
  await expect(legend).toHaveCount(count);
  const whyTexts = await legend.allInnerTexts();
  // the bills why names the biggest bill, and counts the rest
  expect(bills.length).toBeGreaterThan(0);
  const biggest = [...bills].sort((a, b) => b.cents - a.cents)[0].merchant.split(/\s+/)[0];
  expect(whyTexts[0].toLowerCase()).toContain(biggest.toLowerCase());
  if (bills.length > 1) expect(whyTexts[0]).toContain(`+ ${bills.length - 1} more`);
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
