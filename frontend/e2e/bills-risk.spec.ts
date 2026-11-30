import { test, expect } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

/** Audit item 6: a day whose forecast dips under the safe line is a day the money
 *  spoken for exceeds what's there — its bill bar earns the warning colour, right
 *  where the risk happens. Demo households are comfortably cash-rich, so the test
 *  lifts the safe line in the served forecast to exercise the wiring end to end. */

test("a forecast dip under the safe line turns that day's bill bar amber", async ({ page }) => {
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    if (body.forecast?.days?.length) {
      // lift the safe line above the forecast's minimum so risk days exist
      body.forecast.safe_cents = Math.max(...body.forecast.days.map((x: any) => x.cents));
    }
    await route.fulfill({ response: res, json: body });
  });
  await page.goto("/?demo=diego&tab=money/bills");
  await expect(page.getByText(/未来 30 天一览|Next 30 days at a glance/)).toBeVisible({ timeout: 15000 });
  // at least one bill bar carries the warning colour
  const warn = page.locator('span[class*="bg-[var(--warning)]"]');
  await expect(warn.first()).toBeVisible();
});

test("a comfortable forecast paints no warning bars", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/bills");
  await expect(page.getByText(/未来 30 天一览|Next 30 days at a glance/)).toBeVisible({ timeout: 15000 });
  expect(await page.locator('span[class*="bg-[var(--warning)]"]').count()).toBe(0);
});
