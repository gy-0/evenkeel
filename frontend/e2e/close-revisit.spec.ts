import { test, expect } from "@playwright/test";

/** The revisit habit: when the close opens on the current month and the server reports the
 *  month that just ended is untouched, a one-line nudge offers to close it. The signal itself
 *  is member-only (backend tests cover when it appears); here we render it via the demo close. */

test.afterEach(async ({ page }) => {
  // Test teardown calls context.close(), whose first step disposes the context's API request
  // context — discarding every stored route.fetch() response body. The month switch below
  // triggers a follow-up /api/month-close request whose handler can still be in flight at that
  // point, and its response.json() then fails with "Response has been disposed". Draining the
  // in-flight handlers here keeps that race out of teardown; behavior "wait" removes the routes
  // first, so no new invocation can slip in behind the wait.
  await page.unrouteAll({ behavior: "wait" });
});

test("an untouched prior month is offered for closing, and the nudge switches to it", async ({ page }) => {
  // The nudge belongs to a close that opens on the current month. In a month's first three days the Months page
  // opens on the month just ended instead, so pin "today" to the 15th of the latest month.
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    d.review.months[0].partial = true;
    d.as_of = `${d.review.months[0].month}-15`;
    await route.fulfill({ response, json: d });
  });
  let patched: string | null = null;
  await page.route("**/api/month-close", async (route) => {
    try {
      const response = await route.fetch();
      const body = await response.json();
      if (!patched && body.available_months?.length > 1) {
        patched = body.available_months[1];
      }
      if (patched && body.month !== patched) {
        body.prior_untouched = patched;
      }
      await route.fulfill({ response, json: body });
    } catch {
      // Never leave a request hanging and never throw from inside a route handler: pass the
      // request through to the real server instead. If interception fails mid-test the page
      // renders the unpatched close, no nudge appears, and the assertions below fail on their own.
      await route.continue().catch(() => {});
    }
  });
  await page.goto("/?demo=maya&tab=money/months#close");
  await expect(page.getByRole("button", { name: /Close it now|现在归档/ })).toBeVisible();
  await page.getByRole("button", { name: /Close it now|现在归档/ }).click();
  // the close switched to the prior month: the nudge disappears and the selector follows
  await expect(page.getByRole("button", { name: /Close it now|现在归档/ })).toBeHidden();
  await expect(page.locator("select").first()).not.toHaveValue("");
});

test("no nudge when the close response carries no untouched prior month", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  await expect(page.getByRole("button", { name: /Close it now|现在归档/ })).toBeHidden();
});
