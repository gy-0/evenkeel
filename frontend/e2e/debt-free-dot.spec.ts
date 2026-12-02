import { test, expect } from "@playwright/test";

/** The debt payoff simulator marks the month the accelerated line touches zero:
 *  the emotional peak of the tool is visible, not implied. */

test("a labeled dot marks the payoff month on the debt chart", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/whatif#debt");
  const sim = page.locator('[aria-label*="payoff"], [aria-label*="还债"]').first();
  await expect(sim).toBeVisible();
  await expect(sim.locator(".recharts-reference-dot").first()).toBeVisible();
  await expect(sim.getByText(/^(free|自由)$/)).toBeVisible();
});
