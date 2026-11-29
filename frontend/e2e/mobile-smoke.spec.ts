import { test, expect } from "@playwright/test";

/** The card pages earn their keep on phones: most card-search traffic is mobile. */
test.use({ viewport: { width: 390, height: 844 } });

test("no horizontal overflow on the card surfaces", async ({ page }) => {
  for (const path of ["/cards", "/cards/best/groceries", "/cards/amex-gold", "/cards/best"]) {
    await page.goto(path);
    // The results arrive over the network after a deliberate debounce: wait for the page to be
    // genuinely full rather than racing a fixed timeout against the dev server.
    await expect.poll(() => page.evaluate(() => document.body.innerText.length), { timeout: 8_000 }).toBeGreaterThan(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `horizontal overflow on ${path}`).toBe(false);
  }
});

test("the matcher form is reachable and usable at phone width", async ({ page }) => {
  await page.goto("/cards");
  const groceries = page.locator("input").first();
  await expect(groceries).toBeVisible();
  const box = await groceries.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  expect(box!.width).toBeGreaterThan(60);
});
