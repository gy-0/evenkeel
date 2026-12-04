import { expect, test } from "@playwright/test";

test("evolution: proactive money radar on Today -> Debt Simulator inline APR & 0% APR card bridge", async ({ page }) => {
  // Diego carries credit card interest + leaks -> triggers Money Radar + Debt Simulator + Card Bridge
  await page.goto("/?demo=diego");
  await expect(page.getByTestId("position-amount")).toBeVisible({ timeout: 15000 });

  // Proactive Money Radar surfaces inline inside Personal CFO command center
  const brief = page.getByTestId("cfo-brief");
  await expect(brief).toBeVisible();
  const radar = page.getByTestId("money-radar");
  await expect(radar).toBeVisible();
  await expect(radar).toContainText(/interest|leaks|utilization/i);

  // Instant 0.1s "Before You Spend" decision check (via spring tab)
  await page.getByTestId("cfo-tab-spend").click();
  const spendCheck = page.getByTestId("instant-spend-check");
  await expect(spendCheck).toBeVisible();
  await spendCheck.locator("input").fill("250");
  await expect(spendCheck).toContainText(/Comfortable|Tight fit|Over safe limit/i);

  // Interactive recurring-cut simulator + persistent Verified Savings logging (via spring tab)
  await page.getByTestId("cfo-cut-toggle").click();
  const panel = page.getByTestId("cfo-cut-panel");
  await expect(panel).toBeVisible();
  await expect(panel).not.toContainText(/RENT|IRS|TUITION|INTEREST/i);
  await panel.locator('button[aria-pressed="false"]').first().click();
  await expect(panel).toContainText(/Simulate 24m in Ask/i);
  await page.getByTestId("log-savings-btn").click();
  await expect(page.getByTestId("savings-ledger")).toBeVisible();
  await expect(brief).toContainText(/Saved \$/i);

  // Clicking the interest alert deep-links straight into Plan -> Debt & idle cash
  await radar.getByRole("button", { name: /Fix now/i }).click();

  const aprInput = page.locator('#planner-debt input[type="number"]').first();
  await expect(aprInput).toBeVisible({ timeout: 15000 });
  const initialVal = await aprInput.inputValue();
  await aprInput.fill("18.5");
  await expect(page.getByRole("button", { name: /Reset rates/i })).toBeVisible();
  await page.getByRole("button", { name: /Reset rates/i }).click();
  await expect(aprInput).toHaveValue(initialVal);

  // Card bridge (0% APR balance transfer or top card) is visible & clickable right inside Debt Simulator
  const bridge = page.getByTestId("debt-card-bridge");
  await expect(bridge).toBeVisible();
  await expect(bridge.getByRole("link", { name: /Apply/i }).first()).toBeVisible();
});
