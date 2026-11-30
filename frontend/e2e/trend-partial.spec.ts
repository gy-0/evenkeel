import { test, expect } from "@playwright/test";

/** A partial month in a trend isn't smaller because life got cheaper — the stripes say the month isn't over. */

test("a partial trend month wears stripes, not a faded solid bar", async ({ page }) => {
  await page.route("**/api/ask", async (route) => {
    await route.fulfill({
      json: {
        question: "show my monthly spending", intent: "trend", router: "rules", currency: "USD", as_of: "2026-11-30",
        headline: null, answer: "Here is your spending by month.", facts: [], method: [], transactions: [], items: [], suggestions: [], followups: [],
        widgets: [{
          id: "t", type: "trend", title: "Spending by month",
          rows: [
            { label: "2026-09", cents: -90000 },
            { label: "2026-10", cents: -95000 },
            { label: "2026-11", cents: -40000, partial: true },
          ],
        }],
      },
    });
  });
  await page.goto("/?demo=maya&tab=ask");
  await page.getByRole("textbox").first().fill("show my monthly spending");
  await page.keyboard.press("Enter");
  // the partial bar carries the hatch class; complete bars don't
  const bars = page.locator(".hatch-partial");
  await expect(bars).toHaveCount(1);
  await expect(page.getByText("so far this month")).toBeVisible();
  // stripes are actually painted: the bar's background-image is a gradient, not none
  const bg = await bars.first().evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(bg).toContain("gradient");
});
