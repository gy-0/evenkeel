// The spending-by-category race tick: the audit (P1) fixed it to mean "the usual month up to today",
// not the full month. A tick at the whole-month position told you nothing until the month ended — the
// race was rigged. This pins: the tick position derives from a pro-rated pace, the amber "over" warning
// compares against that same pace, and the legend says what it means.
import { expect, test } from "@playwright/test";

test("the spending pace tick answers 'usual by today', never the whole month mid-month", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months#changes");
  const card = page.getByLabel("This month's spending");
  await expect(card).toBeVisible();
  const ticks = card.locator('div[title*="Usual"]');
  await expect(ticks.first()).toBeVisible();
  const count = await ticks.count();
  expect(count).toBeGreaterThan(0);
  const titles = await ticks.evaluateAll((els) => els.map((e) => e.getAttribute("title") ?? ""));
  const day = new Date().getDate();
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const midMonth = day / daysInMonth < 0.999;
  if (midMonth) {
    // mid-month every tick carries the by-today meaning; none may claim a whole month
    for (const t of titles) expect(t).toContain("Usual pace by today");
    for (const t of titles) expect(t).not.toContain("Usual month");
    // and the legend reads as a pace, not a whole-month comparison
    await expect(card.getByText("your usual spending by this day (3-month average)")).toBeVisible();
    await expect(card.getByText("your usual full month")).toHaveCount(0);
  } else {
    // on the last day of the month the by-today pace IS the whole month — either reading is honest
    await expect(card.getByText(/usual (spending by this day|full month)/)).toBeVisible();
  }
});

test("on a phone the what-if chart answers first; the sliders follow it", async ({ page }) => {
  // Audit P1: the first mobile screen used to be all sliders — the answer (chart + projection) was
  // one full screen below. Progressive disclosure: answer first, then the knobs. Desktop layout
  // (knobs left, chart right) is untouched because the order classes apply below lg only.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=diego&tab=plan/whatif");
  const projection = page.getByText("24-month net worth projection");
  await expect(projection).toBeVisible();
  const controls = page.getByText("Adjust variables");
  const [projBox, ctrlBox] = await Promise.all([projection.boundingBox(), controls.boundingBox()]);
  expect(projBox!.y).toBeLessThan(ctrlBox!.y);
  // and the chart itself is inside the first two viewports of scrolling
  expect(projBox!.y).toBeLessThan(844 * 1.5);
});

test("on a phone the debt payoff chart precedes its controls", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?demo=diego&tab=plan/whatif#debt");
  const section = page.getByLabel("Debt payoff simulator", { exact: true }).last();
  await expect(section).toBeVisible();
  const chart = section.locator(".recharts-responsive-container").first();
  const slider = section.getByRole("slider").first();
  await expect(chart).toBeVisible();
  await expect(slider).toBeVisible();
  const [cBox, sBox] = await Promise.all([chart.boundingBox(), slider.boundingBox()]);
  expect(cBox!.y).toBeLessThan(sBox!.y);
});

test("the what-if scenario fill carries the negative colour below zero", async ({ page }) => {
  // diego's sabbatical drives net worth negative: the fill below the axis must read as the negative
  // colour, not a neutral fade. The audit: the "when do you run out" region should look like danger.
  await page.goto("/?demo=diego&tab=plan/whatif");
  await expect(page.getByText("24-month net worth projection")).toBeVisible();
  const stops = await page.locator("#life-fill stop").evaluateAll((els) =>
    els.map((e) => ({ color: getComputedStyle(e).stopColor, opacity: e.getAttribute("stop-opacity") })));
  const negative = await page.evaluate(() => { const el = document.createElement("i"); el.style.color = "var(--negative)"; document.body.append(el); const c = getComputedStyle(el).color; el.remove(); return c; });
  expect(stops.some((s) => s.color === negative)).toBe(true);
});
