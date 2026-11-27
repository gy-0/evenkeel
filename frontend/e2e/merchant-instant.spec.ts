import { expect, test } from "@playwright/test";

// Opening a transaction shows the merchant's website at once: it comes with the overview, not a second request.
test("a transaction opens with the merchant's website already there, even when the merchant lookup is slow", async ({ page }) => {
  let asked = 0;
  await page.route("**/api/merchant?**", async (route) => { asked += 1; await new Promise((r) => setTimeout(r, 5000)); await route.continue(); });
  await page.goto("/?demo=maya&tab=money/transactions");
  await page.getByRole("button", { name: /Open transaction details for Trader/ }).first().click();
  await expect(page.getByRole("link", { name: "traderjoes.com" })).toBeVisible({ timeout: 1000 });
  expect(asked).toBe(0);
});
