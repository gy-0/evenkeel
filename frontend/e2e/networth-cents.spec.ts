import { expect, test } from "@playwright/test";

// Today and Accounts show the same net worth to the cent: Accounts used to round ($122,418) while Today read
// $122,417.66, so the two screens disagreed about one number.
test("Accounts' net worth carries the same cents as Today's", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?demo=maya");
  const today = page.getByTestId("position-amount");
  await expect(today).toBeVisible({ timeout: 15_000 });
  const cents = /\.\d\d/.exec((await today.innerText()).replace(/\s/g, ""))?.[0];
  expect(cents).toBeTruthy();
  await page.goto("/?demo=maya&tab=money/accounts");
  await expect(page.getByTestId("networth-cents")).toHaveText(cents!);
  await expect(page.getByTestId("networth-figure").locator(".sr-only")).toContainText(cents!);
});

// The dots under the wallet never sit on the card, whatever height the phone leaves the wallet.
for (const [w, h] of [[375, 812], [390, 844], [375, 667], [430, 932]] as const) {
  test(`wallet dots clear the card at ${w}×${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/?demo=maya");
    const card = page.locator(".wallet-card").first(), dots = page.getByTestId("wallet-dots");
    await expect(dots).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(600);
    const c = (await card.boundingBox())!, d = (await dots.boundingBox())!;
    expect(d.y).toBeGreaterThanOrEqual(c.y + c.height + 4);
  });
}

// The net-worth label under the asset bar hangs at the marker but never spills past the card's edge on a phone.
test("the net-worth label under the asset bar stays inside the card", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?demo=maya&tab=money/accounts");
  const scale = page.getByTestId("networth-scale"), label = page.getByTestId("networth-gap");
  await expect(label).toBeVisible({ timeout: 15_000 });
  const s = (await scale.boundingBox())!, l = (await label.boundingBox())!;
  expect(l.x).toBeGreaterThanOrEqual(s.x - 0.5);
  expect(l.x + l.width).toBeLessThanOrEqual(s.x + s.width + 0.5);
});
