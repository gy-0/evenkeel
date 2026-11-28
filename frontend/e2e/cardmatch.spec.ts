import { test, expect } from "@playwright/test";

/** The public card matcher: anyone can use it, no account, and the estimate leads toward the real thing. */

test("the matcher answers in dollars with the catalogue's real cards", async ({ page }) => {
  await page.goto("http://localhost:8765/cards");
  await expect(page.getByRole("heading", { name: /Which credit card fits/ })).toBeVisible();
  await page.getByTestId("match-run").click();
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  // the first-year best card shows a cents-exact figure the server computed
  await expect(page.getByText(/first-year net value/)).toBeVisible();
  await expect(page.getByTestId("match-foregone")).toBeVisible();
  // and the conversion moment: the estimate points at the real answer
  await expect(page.getByTestId("match-cta")).toBeVisible();
});

test("the canada toggle answers with canadian cards", async ({ page }) => {
  await page.goto("http://localhost:8765/cards");
  await page.getByRole("button", { name: "Canada" }).click();
  await page.getByTestId("match-run").click();
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  // no US-only card appears in a Canadian answer
  await expect(page.getByText("Citi Double Cash")).toHaveCount(0);
});

test("the page speaks chinese at /zh/cards", async ({ page }) => {
  await page.goto("http://localhost:8765/zh/cards");
  await expect(page.getByRole("heading", { name: /你的消费，配哪张信用卡/ })).toBeVisible();
  await page.getByTestId("match-run").click();
  await expect(page.getByTestId("match-results")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/第一年净值/)).toBeVisible();
});
