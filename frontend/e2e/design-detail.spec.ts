import { expect, test } from "@playwright/test";

const ledger = "/?demo=maya&tab=money/transactions";
test("desktop detail identifies the exact account and returns keyboard focus to the row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(ledger);
  const opener = page.getByRole("button", { name: /^Open transaction details for New Seasons/ }).first();
  await opener.focus(); await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog");
  for (const text of ["Posted", "USD", "Chase", "Total Checking •• 0042", "On your statement: NEW SEASONS MARKET"]) {
    await expect(sheet.getByText(text, { exact: true })).toBeInViewport();
  }
  await expect(sheet).toHaveCSS("animation-name", "none");
  const history = sheet.locator("summary");
  await expect(sheet.getByText("Visits", { exact: true })).toBeHidden();
  await history.focus(); await page.keyboard.press("Space");
  await expect(sheet.getByText("Visits", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape"); await expect(opener).toBeFocused();
});

test.describe("phone detail", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  test("touch review and return work with history expanded", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
    await page.goto(ledger);
    await page.getByRole("button", { name: /^打开 New Seasons/ }).first().tap();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByText("已入账", { exact: true })).toBeInViewport();
    await expect(sheet.getByText("NEW SEASONS MARKET", { exact: true }).last()).toBeInViewport();
    await sheet.locator("summary").tap();
    await expect(sheet.getByText("次数", { exact: true })).toBeVisible();
    const review = sheet.getByRole("button", { name: "标为已核对" });
    await expect(review).toBeInViewport(); await review.tap();
    await expect(sheet.getByRole("button", { name: "标为未核对" })).toBeVisible();
    await sheet.getByRole("button", { name: "完成" }).tap(); await expect(sheet).toBeHidden();
  });
});
