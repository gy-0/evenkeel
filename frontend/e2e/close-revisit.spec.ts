import { test, expect } from "@playwright/test";

/** The revisit habit: when the close opens on the current month and the server reports the
 *  month that just ended is untouched, a one-line nudge offers to close it. The signal itself
 *  is member-only (backend tests cover when it appears); here we render it via the demo close. */

test("an untouched prior month is offered for closing, and the nudge switches to it", async ({ page }) => {
  let patched: string | null = null;
  await page.route("**/api/month-close", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    if (!patched && body.available_months?.length > 1) {
      patched = body.available_months[1];
    }
    if (patched && body.month !== patched) {
      body.prior_untouched = patched;
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto("/?demo=maya&tab=money/months");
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
