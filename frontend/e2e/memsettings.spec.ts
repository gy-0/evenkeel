import { test, expect } from "@playwright/test";

// The Settings memory data-management row: every fact visible, editable, deletable.
// Memory is only what the member asked Plainsight to keep and never input to math —
// this card is where they audit it.

test("settings memory card lists, edits and deletes a memory", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.waitForTimeout(2000);
  const close = page.getByRole("button", { name: "See today" });
  if (await close.count()) await close.click();
  await page.evaluate(() => localStorage.setItem("plainsight.memory.v1", JSON.stringify([{ id: "t1", text: "I'm expecting a baby in March" }])));
  await page.goto("/?demo=maya&tab=settings");
  await page.waitForTimeout(1500);
  await expect(page.getByText("I'm expecting a baby in March")).toBeVisible({ timeout: 10_000 });

  // the card tells the honest rule: memories never change a figure
  await expect(page.getByText(/they never change a figure/i)).toBeVisible();

  // edit it
  await page.getByRole("button", { name: /Edit/ }).first().click();
  await page.locator("input[value*=baby]").fill("I'm expecting twins in March");
  await page.keyboard.press("Enter");
  await expect(page.getByText("I'm expecting twins in March")).toBeVisible();

  // delete it — the empty state explains how memory begins
  await page.getByRole("button", { name: /Delete/ }).first().click();
  await expect(page.getByText("Nothing remembered yet")).toBeVisible();
});

test("settings memory card is empty-honest with no memory", async ({ page }) => {
  await page.goto("/?demo=maya&tab=settings");
  await page.waitForTimeout(1500);
  await expect(page.getByText(/Nothing remembered yet/i)).toBeVisible({ timeout: 10_000 });
});
