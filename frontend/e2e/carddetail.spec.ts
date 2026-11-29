import { test, expect } from "@playwright/test";

/** The per-card public pages: every catalogue card gets an address a search engine can index. */

test("a card detail page lays out the real terms", async ({ page }) => {
  await page.goto("/cards/chase-sapphire-preferred");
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
  await page.goto("/cards/amex-gold");
  await expect(page.getByText(/caps at/)).toHaveCount(2); // dining $50k and groceries $25k caps
});

test("the page speaks chinese at /zh/cards/<id>", async ({ page }) => {
  await page.goto("/zh/cards/wealthsimple-visa-infinite");
  await expect(page.getByText(/消费怎么返/)).toBeVisible();
  await expect(page.getByText(/值得知道的细节/)).toBeVisible();
});

test("an unknown card is honest about it", async ({ page }) => {
  await page.goto("/cards/not-a-real-card");
  await expect(page.getByText(/isn't in the catalogue/)).toBeVisible();
});

test("a cash card never claims a zero point value", async ({ page }) => {
  // Cash cards earn cash, not points — "each point is worth 0¢" would read as a broken fact.
  await page.goto("/cards/amex-blue-cash-preferred");
  await expect(page.getByText(/cash floor/)).toHaveCount(0);
  await page.goto("/zh/cards/amex-blue-cash-preferred");
  await expect(page.getByText(/美分计/)).toHaveCount(0);
  // and a true points card still says how its points are valued
  await page.goto("/cards/amex-cobalt-ca");
  await expect(page.getByText(/cash floor/)).toBeVisible();
});
