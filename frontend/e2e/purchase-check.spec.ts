import { expect, test } from "@playwright/test";

test("purchase check preserves exact cents and rejects ambiguous prices", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const hero = page.getByTestId("safe-hero");
  await hero.getByRole("button").first().click();
  const cents = Number(await page.locator('[data-part="safe"]').getAttribute("data-cents"));
  expect(cents).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await hero.getByText("What if I buy something today?").click();
  const price = hero.getByLabel("Total price (USD)");
  await price.fill(((cents - 1) / 100).toFixed(2));
  await expect(hero.getByRole("status")).toContainText("$0.01 would remain");
  await expect(hero.getByRole("link", { name: /Compare rewards/ })).toHaveAttribute("href", "/cards?c=us#wallet");
  await price.fill(((cents + 1) / 100).toFixed(2));
  await expect(hero.getByRole("status")).toContainText("$0.01 over");
  await price.fill("1.999");
  await expect(hero.getByRole("status")).toContainText("two decimal places");
});
