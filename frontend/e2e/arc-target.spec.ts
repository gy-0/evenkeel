import { test, expect } from "@playwright/test";

/** Audit item 7: the arc doesn't just show where utilization is — it marks where to aim.
 *  A household above the best band gets the target beacon at 10% with the pay-down amount;
 *  a household already under 10% has nothing to aim for. The beacon is ink — paying down
 *  is money out; green belongs to money in. */

test("above the best band: the target beacon and its pay-down label appear", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan/track#credit");
  await expect(page.getByTestId("util-target-dot")).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId("util-target-label")).toContainText(/还 \$\d.*10%|Pay \$\d.* 10%/);
});

test("already in the best band: no beacon", async ({ page }) => {
  // maya's balance moves with the calendar, so pin her card under 10% of its limit for this check
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    d.credit.utilization = 0.05;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=plan/track#credit");
  await expect(page.getByTestId("utilization-arc")).toBeVisible({ timeout: 20000 });
  expect(await page.getByTestId("util-target-dot").count()).toBe(0);
});

for (const [label, vp, lang] of [["desktop", { width: 1280, height: 900 }, "en"], ["phone", { width: 375, height: 812 }, "zh"]] as const) {
  test(`the gauge's parts never overlap and the legend's ranges stay on one line (${label}, ${lang})`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.goto(`/?demo=diego&lang=${lang}&tab=plan/track#credit`);
    const figure = page.getByTestId("credit-utilization");
    const caption = page.getByTestId("util-target-label");
    await expect(caption).toBeVisible({ timeout: 20000 });
    const f = (await figure.boundingBox())!, c = (await caption.boundingBox())!;
    expect(c.y).toBeGreaterThanOrEqual(f.y + f.height); // the pay-down line sits under the figure, not across it
    const arc = (await page.getByTestId("utilization-arc").locator("svg").boundingBox())!;
    expect(f.y + f.height).toBeLessThanOrEqual(arc.y + arc.height + 1); // the figure sits inside the bowl
    // each range ("0–10%", "30–50%"…) is one line of text
    const ranges = page.getByTestId("utilization-legend").locator("dt");
    for (const h of await ranges.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeLessThan(24);
  });
}
