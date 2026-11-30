import { expect, test } from "@playwright/test";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

test("a long bank error notice stays inside the phone viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d = await response.json() as Overview;
    d.institutions = [{ ...d.institutions[0], name: "First National Bank Of The Greater Pacific Northwest Region", error: { code: "UNKNOWN", message: "upstreamtimedoutwhilevalidatingtheconsenttokenfortheinstitutionsession" } }];
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya");
  const banner = page.getByText(/couldn't be refreshed/).first();
  await expect(banner).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
