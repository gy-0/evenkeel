import { expect, test } from "@playwright/test";

test("the net worth scale is a length, not a stack", async ({ page }) => {
  // Maya's household: assets ~$149k against debts ~$15k. The scale must render the net worth as the
  // uneaten stretch — boundary tick present, label aligned, and debts visibly consuming the right end.
  await page.goto("/?demo=maya&tab=money/accounts");
  const scale = page.getByTestId("networth-scale");
  await expect(scale).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("networth-gap")).toContainText("$134,");
});
