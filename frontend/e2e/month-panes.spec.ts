import { test, expect } from "@playwright/test";

/** The monthly brief is four panes behind one tab row, not one long scroll: each job is a tap from the top. */

test("the brief opens on its overview and every pane is one tap away", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  const tabs = page.getByRole("tablist", { name: "Monthly brief sections" });
  await expect(tabs.getByRole("tab")).toHaveText([/^Overview/, /^Leaks/, /^Changes/, /^Reconcile/]);
  await expect(tabs.getByRole("tab", { name: /^Overview/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("month-receipt")).toBeVisible();
  // the other panes' content is not stacked underneath
  await expect(page.getByText("Money slipping through the cracks")).toHaveCount(0);
  await expect(page.getByTestId("monthly-close")).toHaveCount(0);
  await tabs.getByRole("tab", { name: /^Leaks/ }).click();
  await expect(page.getByText("Money slipping through the cracks")).toBeVisible();
  await expect(page.getByTestId("month-receipt")).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe("#leaks");
  // arrow keys move between panes
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { name: /^Changes/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("This month's spending")).toBeVisible();
});

test("a link to a pane lands on it", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months#close");
  await expect(page.getByRole("tab", { name: "Reconcile" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("monthly-close")).toBeVisible();
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("all four panes fit across a phone, in Chinese too", async ({ page }) => {
    for (const lang of ["en", "zh"]) {
      await page.addInitScript((l) => localStorage.setItem("plainsight.lang", l), lang);
      await page.goto("/?demo=maya&tab=money/months");
      const tabs = page.getByTestId("month-panes").getByRole("tab");
      await expect(tabs).toHaveCount(4);
      const last = (await tabs.nth(3).boundingBox())!;
      expect(last.x + last.width).toBeLessThanOrEqual(375);
    }
  });
});
