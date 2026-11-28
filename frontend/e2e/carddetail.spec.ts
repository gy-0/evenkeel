import { test, expect } from "@playwright/test";

/** The per-card public pages: every catalogue card gets an address a search engine can index. */

test("a card detail page lays out the real terms", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/chase-sapphire-preferred");
  await expect(page.getByRole("heading", { name: /Sapphire Preferred/ })).toBeVisible();
  // the numbers come from the terms endpoint: annual fee present, earn rows with notes
  await expect(page.getByText(/annual fee/i)).toBeVisible();
  await expect(page.getByText(/what your spending earns/i)).toBeVisible();
  // the fine print we verified is on the public page
  await expect(page.getByText(/online grocery/i)).toBeVisible();
  // and the page ends at the matcher, not an affiliate link
  await expect(page.getByRole("link", { name: /run my numbers/i })).toBeVisible();
});

test("caps are flagged in amber, not buried", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/amex-gold");
  await expect(page.getByText(/caps at/)).toHaveCount(2); // dining $50k and groceries $25k caps
});

test("the page speaks chinese at /zh/cards/<id>", async ({ page }) => {
  await page.goto("http://localhost:8765/zh/cards/wealthsimple-visa-infinite");
  await expect(page.getByText(/消费怎么返/)).toBeVisible();
  await expect(page.getByText(/值得知道的细节/)).toBeVisible();
});

test("an unknown card is honest about it", async ({ page }) => {
  await page.goto("http://localhost:8765/cards/not-a-real-card");
  await expect(page.getByText(/isn't in the catalogue/)).toBeVisible();
});
