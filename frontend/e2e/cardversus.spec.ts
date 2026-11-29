import { expect, test } from "@playwright/test";

/** The versus pages: curated head-to-head comparisons, symmetric in either order, honest in never
 *  declaring a winner — the matcher's door is the only verdict they offer. */

test("a versus page compares the two cards line by line", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/amex-gold/vs/chase-sapphire-preferred");
  await expect(page.getByRole("heading", { name: /vs/i })).toBeVisible();
  await expect(page.getByTestId("versus-table")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("American Express® Gold Card").first()).toBeVisible();
  await expect(page.getByText("Chase Sapphire Preferred Card").first()).toBeVisible();
  // the rows a shopper actually checks
  await expect(page.getByText("Annual fee").first()).toBeVisible();
  await expect(page.getByText("Welcome offer").first()).toBeVisible();
  await expect(page.getByText("Foreign transaction fee").first()).toBeVisible();
  // the honest verdict: no declared winner, only the matcher
  await expect(page.getByTestId("versus-cta")).toBeVisible();
  await expect(page.getByText(/Which one wins\? Your spending decides/)).toBeVisible();
});

test("the reversed order renders the same fight", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/chase-sapphire-preferred/vs/amex-gold");
  await expect(page.getByTestId("versus-table")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("American Express® Gold Card").first()).toBeVisible();
});

test("a junk versus pair hits the not-in-catalogue screen", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/apple-card/vs/amex-gold");
  await expect(page.getByText(/isn't in the catalogue/)).toBeVisible({ timeout: 10_000 });
});

test("the versus page speaks chinese", async ({ page }) => {
  await page.goto("http://localhost:8765/zh/cards/amex-cobalt-ca/vs/scotiabank-gold-amex");
  await expect(page.getByTestId("versus-table")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("年费").first()).toBeVisible();
  await expect(page.getByText(/哪张赢/)).toBeVisible();
});

test("the versus page fits a phone width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:8765/cards/amex-gold/vs/chase-sapphire-preferred");
  await expect(page.getByTestId("versus-table")).toBeVisible({ timeout: 10_000 });
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(392);
});

test("a detail page links its curated fights", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/chase-sapphire-preferred");
  await expect(page.getByText("Head to head")).toBeVisible({ timeout: 10_000 });
  const link = page.getByRole("link", { name: /vs American Express/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/cards\/amex-gold\/vs\/chase-sapphire-preferred/);
  await expect(page.getByTestId("versus-table")).toBeVisible({ timeout: 10_000 });
});
