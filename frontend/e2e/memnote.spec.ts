import { test, expect } from "@playwright/test";

// Memory influencing a decision answer: after the user confirms a memory, an afford answer
// carries the honest note — the fact beside the arithmetic, the number unchanged.

test("a confirmed memory surfaces honestly on a later decision answer", async ({ page }) => {
  await page.goto("/?demo=maya&tab=ask");
  await page.waitForTimeout(1800);
  const box = page.locator("input").last();
  await box.waitFor({ timeout: 10_000 });
  await box.fill("Remember that I'm expecting a baby in March");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/once you confirm/i)).toBeVisible({ timeout: 12_000 });
  const chip = page.getByRole("button", { name: /remember it|Remember/i });
  if (await chip.count()) await chip.first().click();
  await page.waitForTimeout(900);
  await box.fill("Can I afford a $1,199 iPhone right now?");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/keep in mind what you asked me to remember/i)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/expecting a baby in March/i).first()).toBeVisible();
});

test("lookups never carry the memory note", async ({ page }) => {
  await page.goto("/?demo=maya&tab=ask");
  await page.waitForTimeout(1500);
  await page.evaluate(() => localStorage.setItem("plainsight.memory.v1", JSON.stringify([{ id: "t1", text: "I'm expecting a baby in March" }])));
  await page.reload();
  await page.waitForTimeout(1800);
  const box = page.locator("input").last();
  await box.fill("What bills are due in the next 2 weeks?");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(3000);
  await expect(page.getByText(/keep in mind what you asked/i)).not.toBeVisible();
});
