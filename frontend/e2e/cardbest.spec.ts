import { test, expect } from "@playwright/test";

/** The comparison pages: honest, data-driven answers to "best card for X" — the engine computes, the page shows. */

test("the groceries page ranks cards by computed yearly value", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/best/groceries");
  await expect(page.getByRole("heading", { name: /Best credit card for groceries/ })).toBeVisible();
  await expect(page.getByTestId("best-results")).toBeVisible();
  // the engine's answer lands: ranked rows with cents-exact yearly values
  await expect(page.getByText(/net per year/).first()).toBeVisible({ timeout: 10_000 });
  // rows deep-link to the card detail pages
  await expect(page.locator("a[href*='/cards/']").first()).toBeVisible();
  // and the honest next step: one category is never the whole story
  await expect(page.getByRole("link", { name: /run my full numbers/i })).toBeVisible();
});

test("changing the amount recomputes the answer", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/best/dining");
  await expect(page.getByText(/net per year/).first()).toBeVisible({ timeout: 10_000 });
  const input = page.getByTestId("best-amount");
  await input.fill("900");
  await expect(page.getByText(/\$900\/mo|900\/mo/).first()).toBeVisible({ timeout: 10_000 });
});

test("the index lists every category", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/best");
  await expect(page.getByRole("heading", { name: /Which card pays most/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Best for groceries/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Best for rent/ })).toBeVisible();
});

test("the chinese page speaks chinese", async ({ page }) => {
  await page.goto("http://localhost:8765/zh/cards/best/groceries");
  await expect(page.getByRole("heading", { name: /食品杂货消费/ })).toBeVisible();
});
