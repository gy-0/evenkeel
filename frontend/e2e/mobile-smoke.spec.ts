import { test, expect } from "@playwright/test";

/** The card pages earn their keep on phones: most card-search traffic is mobile. */
test.use({ viewport: { width: 390, height: 844 } });

test("no horizontal overflow on the card surfaces", async ({ page }) => {
  for (const path of ["/cards", "/cards/best/groceries", "/cards/amex-gold", "/cards/best"]) {
    await page.goto(`http://localhost:8765${path}`);
    await page.waitForTimeout(700);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, `horizontal overflow on ${path}`).toBe(false);
    // and the content is genuinely present, not an empty shell
    const text = await page.evaluate(() => document.body.innerText.length);
    expect(text, `empty page at ${path}`).toBeGreaterThan(300);
  }
});

test("the matcher form is reachable and usable at phone width", async ({ page }) => {
  await page.goto("http://localhost:8765/cards");
  const groceries = page.locator("input").first();
  await expect(groceries).toBeVisible();
  const box = await groceries.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  expect(box!.width).toBeGreaterThan(60);
});
