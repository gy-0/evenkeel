import { test, expect } from "@playwright/test";

/** The savings rate is the month's verdict, read as "of every $100 that came in, $x stayed":
 *  the per-hundred anchor the audit asked for. It used to sit in a ring on a stats grid;
 *  the month receipt replaced that grid, so the verdict now prints on the receipt. */

type Brief = { month: string; partial: boolean; savings_rate: number | null };

test.use({ reducedMotion: "reduce" });

test("a positive savings rate prints on the receipt with the per-hundred caption", async ({ page }) => {
  let months: Brief[] = [];
  // Pin "today" to the 2nd of the latest month, so the receipt opens on the month just closed whatever the calendar says.
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    d.review.months[0].partial = true;
    d.as_of = `${d.review.months[0].month}-02`;
    months = d.review.months;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=money/months");
  const receipt = page.getByTestId("month-receipt");
  await expect(receipt).toBeVisible({ timeout: 15000 });
  const m = months[1];
  expect(m.savings_rate).toBeGreaterThan(0);
  await expect(receipt.locator('[data-line="rate"]')).toContainText(`${m.savings_rate}%`);
  await expect(receipt).toContainText(`$${Math.round(m.savings_rate!)} of every $100 stayed`);
});
