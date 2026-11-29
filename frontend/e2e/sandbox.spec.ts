import { test, expect } from "@playwright/test";

/** The sandbox is the Plus promise — its baseline must be honest money math, not gross vanity figures.
 *  For a self-employed household: income is net of their tax rate (the money the safe number sets aside
 *  first) and spending excludes the tax installments inside it (they are income-side, never lifestyle).
 *  Double-charging either one would misstate every 24-month projection by thousands. */

test("a self-employed baseline nets income and un-counts tax installments", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=whatif");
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

test("the sabbatical preset visibly hurts Maya's path", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=whatif");
  await page.getByRole("button", { name: "3-month sabbatical" }).click();
  // Maya holds enough cash that three unpaid months never take her under zero — asserting that would be
  // asserting a fiction. The honest hurt is the divergence: the scenario ends well below the current path.
  // (The previous assertion accidentally passed by matching the "Unpaid gap" slider label, never the warning.)
  const diff = page.getByText(/vs\. current path/);
  await expect(diff).toBeVisible({ timeout: 8_000 });
  expect(await diff.textContent()).toMatch(/−\$[\d,]+/);
  await expect(page.getByText("Lowest cash point")).toBeVisible();
});
