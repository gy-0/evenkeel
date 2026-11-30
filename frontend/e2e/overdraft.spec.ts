import { expect, test } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

// The owner's TD chequing has a $300 overdraft. It was shown as a $300 "credit limit", with his positive balance as a
// percentage of it. An overdraft line is borrowing: shown apart, never as credit used, never as cash.
test("a chequing account's overdraft is shown as overdraft protection, not credit used", async ({ page }) => {
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    const chk = o.accounts.find((a: { name: string }) => a.name === "Total Checking");
    Object.assign(chk, { overdraft_cents: 30000, limit_cents: null, available_cents: chk.balance_cents + 30000 });
    await route.fulfill({ response: res, json: o });
  });
  await page.goto("/?demo=maya&tab=money&view=accounts");
  await page.getByRole("button", { name: /Total Checking/ }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Overdraft protection")).toBeVisible();
  await expect(sheet.getByText(/Up to \$300 · borrowed, not counted as cash/)).toBeVisible();
  await expect(sheet.getByText("Credit used")).toHaveCount(0);
  await expect(sheet.getByText("Credit limit")).toHaveCount(0);
});
