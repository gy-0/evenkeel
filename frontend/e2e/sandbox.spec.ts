import { test, expect } from "@playwright/test";

/** The sandbox is the Plus promise — its baseline must be honest money math, not gross vanity figures.
 *  For a self-employed household: income is net of their tax rate (the money the safe number sets aside
 *  first) and spending excludes the tax installments inside it (they are income-side, never lifestyle).
 *  Double-charging either one would misstate every 24-month projection by thousands. */

test("a self-employed baseline nets income and un-counts tax installments", async ({ page }) => {
  // The demo's monthly figures follow the day, so read the server's profile and check the arithmetic against it.
  let prof: { income_cents: number; spending_cents: number; tax_paid_cents: number } | null = null;
  let rate = 0;
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    prof = d.review.profile;
    rate = d.cash.safe.self_employed ? (d.cash.safe.tax_rate_pct ?? 25) / 100 : 0;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=plan&view=whatif");
  const desc = page.getByText(/Baseline: \$[\d,]+\/mo in/);
  await expect(desc).toBeVisible({ timeout: 15_000 });
  const text = (await desc.textContent())!;
  const inc = Number(text.match(/\$([\d,]+)\/mo in/)![1].replace(/,/g, ""));
  const out = Number(text.match(/in · \$([\d,]+)\/mo out/)![1].replace(/,/g, ""));
  // Maya is self-employed: income is net of her tax rate, and her tax installments leave spending.
  expect(rate).toBeGreaterThan(0);
  expect(prof!.tax_paid_cents).toBeGreaterThan(0);
  expect(Math.abs(inc - (prof!.income_cents * (1 - rate)) / 100)).toBeLessThanOrEqual(1);
  expect(Math.abs(out - (prof!.spending_cents - prof!.tax_paid_cents) / 100)).toBeLessThanOrEqual(1);
  expect(inc).toBeLessThan(prof!.income_cents / 100);
  expect(out).toBeLessThan(prof!.spending_cents / 100);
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
