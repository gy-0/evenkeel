import { test, expect } from "@playwright/test";

/** The bands a score cares about are one segmented bar with a marker where you stand. A household above the best
 *  band gets the pay-down line to reach it; a household already under 10% has nothing to aim for. */

test("above the best band: the pay-down line names what to pay to get under 10%", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan/track#credit");
  await expect(page.getByTestId("util-target-label")).toContainText(/还 \$\d.*10%|Pay \$\d.*10%/, { timeout: 20000 });
});

test("already in the best band: no pay-down line", async ({ page }) => {
  // maya's balance moves with the calendar, so pin her card under 10% of its limit for this check
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    d.credit.utilization = 0.05;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=plan/track#credit");
  await expect(page.getByTestId("utilization-gauge")).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("util-target-label")).toHaveCount(0);
});

for (const [label, vp, lang] of [["desktop", { width: 1280, height: 900 }, "en"], ["phone", { width: 375, height: 812 }, "zh"]] as const) {
  test(`the marker stands at the figure's place on the band bar, and nothing wraps (${label}, ${lang})`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto(`/?demo=diego&lang=${lang}&tab=plan/track#credit`);
    const gauge = page.getByTestId("utilization-gauge");
    await expect(page.getByTestId("credit-utilization")).toHaveText(/^\d+%$/, { timeout: 20000 });
    await page.waitForTimeout(1200); // the figure rolls and the marker eases into place
    const shown = Number((await page.getByTestId("credit-utilization").innerText()).replace("%", ""));
    const bar = (await gauge.locator("[data-segment]").first().evaluate((e) => e.parentElement!.getBoundingClientRect().toJSON())) as DOMRect;
    const m = (await gauge.locator("[data-marker]").boundingBox())!;
    expect(Math.abs(m.x + m.width / 2 - (bar.x + (bar.width * shown) / 100))).toBeLessThan(4);
    // the 10/30/50 boundaries are labelled over the bar
    await expect(gauge).toContainText("10%");
    await expect(gauge).toContainText("50%");
    // the "You" tag stands under the marker, on one line and inside the bar's width
    const tag = (await page.getByTestId("credit-you").boundingBox())!;
    expect(tag.height).toBeLessThan(30);
    expect(tag.x).toBeGreaterThanOrEqual(bar.x - 1);
    expect(tag.x + tag.width).toBeLessThanOrEqual(bar.x + bar.width + 1);
    expect(Math.abs(tag.x + tag.width / 2 - (m.x + m.width / 2))).toBeLessThan(tag.width / 2);
  });
}
