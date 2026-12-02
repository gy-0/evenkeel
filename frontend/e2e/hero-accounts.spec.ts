import { expect, test } from "@playwright/test";

// The first screen sells "all your money, in one place": the card beside the headline is every account the demo
// household has, adding up to one net worth. It must not lead with safe-to-spend (owner ruling, 2026-12-01).

for (const [path, label] of [["/", "Net worth"], ["/zh", "净资产"]] as const) {
  test(`the hero card on ${path} adds up five banks into one net worth`, async ({ page }) => {
    await page.goto(path);
    const card = page.getByTestId("hero-accounts");
    await expect(card).toContainText(label);
    await expect(card.locator("li")).toHaveCount(6);
    // The total is the sum of the rows it sits above.
    await expect(card.locator(".hero-amount")).toHaveText("$118,690.23", { timeout: 10_000 });
    const rows = await card.locator("li .tnum").allInnerTexts();
    const sum = rows.reduce((s, t) => s + Math.round(Number(t.replace(/[^0-9.]/g, "")) * 100) * (/[−-]/.test(t) ? -1 : 1), 0);
    expect(sum).toBe(11869023);
    await expect(card).not.toContainText(/Safe to spend|能放心花/);
  });
}

test("the hero card fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const card = page.getByTestId("hero-accounts");
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
