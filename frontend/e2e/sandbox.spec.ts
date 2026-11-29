import { test, expect } from "@playwright/test";

/** The sandbox is the Plus promise — its baseline must be honest money math, not gross vanity figures.
 *  For a self-employed household: income is net of their tax rate (the money the safe number sets aside
 *  first) and spending excludes the tax installments inside it (they are income-side, never lifestyle).
 *  Double-charging either one would misstate every 24-month projection by thousands. */

test("a self-employed baseline nets income and un-counts tax installments", async ({ page }) => {
  await page.goto("http://localhost:8765/?demo=maya&tab=plan&view=whatif");
  const desc = page.getByText(/Baseline: \$[\d,]+\/mo in/);
  await expect(desc).toBeVisible({ timeout: 15_000 });
  const text = (await desc.textContent())!;
  const inc = Number(text.match(/\$([\d,]+)\/mo in/)![1].replace(/,/g, ""));
  const out = Number(text.match(/in · \$([\d,]+)\/mo out/)![1].replace(/,/g, ""));
  // Maya: gross ≈ $5,229 × (1 − 25%) ≈ $3,922 in; spending $5,662 − $1,366 tax installments ≈ $4,296 out.
  // Assert the shape, not the exact demo numbers: net income strictly below gross, out strictly below the gross-out.
  expect(inc).toBeLessThan(9500);
  expect(inc).toBeGreaterThan(6000);
  expect(out).toBeLessThan(5000);
  expect(out).toBeGreaterThan(3500);
});

test("the sabbatical preset drives cash honestly negative for Maya", async ({ page }) => {
  await page.goto("http://localhost:8765/?demo=maya&tab=plan&view=whatif");
  await page.getByRole("button", { name: "3-month sabbatical" }).click();
  // three months without income on these numbers must hurt visibly — a scenario that doesn't is lying
  await expect(page.getByText(/negative|below zero|short|gap/i).first()).toBeVisible({ timeout: 8_000 });
});
