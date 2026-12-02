import { expect, test } from "@playwright/test";

test("the net worth scale is a length, not a stack", async ({ page }) => {
  // The scale renders the net worth as the uneaten stretch of assets. Balances move with the demo's day,
  // so the label is checked against the server's own net worth rather than a constant.
  let net = 0;
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    net = d.net_worth.net_cents;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=money/accounts");
  const scale = page.getByTestId("networth-scale");
  await expect(scale).toBeVisible({ timeout: 10_000 });
  expect(net).toBeGreaterThan(0);
  await expect(page.getByTestId("networth-gap")).toContainText("$" + Math.round(net / 100).toLocaleString("en-US"));
});
