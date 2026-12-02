import { test, expect } from "@playwright/test";

// Plan splits each view into panes behind one tab row, so nothing hides at the bottom of a long scroll.
const VIEWS: [string, string[]][] = [
  ["now", ["Money moves", "Cards"]],
  ["track", ["Goals", "Credit"]],
  ["whatif", ["Life sandbox", "Debt & idle cash", "Assumptions"]],
];

for (const [view, tabs] of VIEWS) {
  test(`plan/${view} shows its parts as tabs, one panel at a time`, async ({ page }) => {
    await page.goto(`/?demo=maya&tab=plan/${view}`);
    const row = page.getByTestId("plan-panes");
    await expect(row.getByRole("tab")).toHaveCount(tabs.length);
    for (const name of tabs) await expect(row.getByRole("tab", { name: new RegExp(`^${name.replace(/[&]/g, "\\$&")}`) })).toBeVisible();
    // the first tab is selected and only its panel is in the page
    await expect(row.getByRole("tab").first()).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("[role=tabpanel]")).toHaveCount(1);
    // choosing another tab swaps the panel and writes the hash so the place survives a reload
    await row.getByRole("tab").nth(1).click();
    await expect(row.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/#\w+/);
    await page.reload();
    await expect(page.getByTestId("plan-panes").getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");
  });
}

test("a deep link opens the named pane", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/track#credit");
  await expect(page.getByTestId("plan-panes").getByRole("tab", { name: /^Credit/ })).toHaveAttribute("aria-selected", "true");
});

test("old links land on the pane that replaced their page", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/credit");
  await expect(page.getByTestId("plan-panes").getByRole("tab", { name: /^Credit/ })).toHaveAttribute("aria-selected", "true");
  await page.goto("/?demo=maya&tab=planner");
  await expect(page.getByTestId("plan-panes").getByRole("tab", { name: /^Debt/ })).toHaveAttribute("aria-selected", "true");
  await page.goto("/?demo=maya&tab=plan&view=cushion");
  await expect(page.getByTestId("plan-panes").getByRole("tab", { name: /^Assumptions/ })).toHaveAttribute("aria-selected", "true");
});

test("the tab row fits a phone without pushing the page sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?demo=maya&tab=plan/whatif");
  await expect(page.getByTestId("plan-panes")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("Chinese tabs read in Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=plan/whatif");
  const row = page.getByTestId("plan-panes");
  await expect(row.getByRole("tab", { name: /^人生沙盘/ })).toBeVisible();
  await expect(row.getByRole("tab", { name: /^还债与闲钱/ })).toBeVisible();
  await expect(row.getByRole("tab", { name: /^假设/ })).toBeVisible();
});
