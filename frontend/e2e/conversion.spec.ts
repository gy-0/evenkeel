import { test, expect } from "@playwright/test";

/** The demo's reveal moment is the conversion moment: the number lands, the next step is right there.
 *  A member never sees it — they're already converted. */
test("the demo reveal offers linking your own bank; the signup dialog opens", async ({ page }) => {
  await page.goto("/");
  await page.getByText(/Maya/).first().click();
  await expect(page.getByTestId("reveal-figure")).toBeVisible({ timeout: 20_000 });
  const cta = page.getByRole("button", { name: "Link my bank and see my own number" });
  await expect(cta).toBeVisible();
  await cta.click();
  await expect(page.getByText(/Create account with a passkey/)).toBeVisible({ timeout: 8_000 });
});

test("the reveal still leads with today: the primary button is See today", async ({ page }) => {
  await page.goto("/");
  await page.getByText(/Maya/).first().click();
  await expect(page.getByTestId("reveal-figure")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "See today" }).click();
  await expect(page.getByText(/Safe to spend|能放心花/).first()).toBeVisible({ timeout: 10_000 });
});
