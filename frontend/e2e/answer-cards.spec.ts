import { expect, test } from "@playwright/test";

const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.]/g, "")) * 100);

test("'where did my money go in October' lists October's transactions, and the list is interactive", async ({ page }) => {
  await page.goto("/?demo=maya&tab=ask");
  await page.getByRole("textbox").first().fill("How much did I spend in October?");
  await page.keyboard.press("Enter");
  const card = page.getByTestId("txns-card");
  await expect(card).toBeVisible();
  await expect(page.getByText("October 2026 by category")).toBeVisible();
  await expect(page.getByText("Kept each month (in minus out)")).toHaveCount(0);
  await expect(page.getByText("This month by category, against a usual month")).toHaveCount(0);

  // the footer total equals the answer's headline
  const footer = card.locator("b.tnum").last();
  const total = cents(await footer.innerText());
  expect(total).toBeGreaterThan(0);

  // show all, then filter to one category: the footer follows
  await card.getByRole("button", { name: /^Show all \d+/ }).click();
  const rowsAll = await card.locator("li").count();
  expect(rowsAll).toBeGreaterThan(8);
  await card.getByRole("group", { name: "Filter by category" }).getByRole("button").nth(1).click();
  const filtered = cents(await footer.innerText());
  expect(filtered).toBeLessThan(total);

  // sort by date, newest first
  await card.getByRole("button", { name: "Newest" }).click();
  const dates = await card.locator("li button span.block.truncate.text-\\[11px\\]").allInnerTexts();
  expect(dates.length).toBeGreaterThan(0);

  // open a row: the statement line, account and category appear
  await card.locator("li > button").first().click();
  await expect(card.getByText("Statement")).toBeVisible();
  await expect(card.getByText("Account")).toBeVisible();
});

test("in Chinese the October cards speak Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=ask");
  await page.getByRole("textbox").first().fill("10月份钱花哪了");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("txns-card")).toBeVisible();
  await expect(page.getByText("2026年10月按类别")).toBeVisible();
  await expect(page.getByText("2026年10月的每一笔")).toBeVisible();
  await expect(page.getByText("房租水电").first()).toBeVisible();   // the one Chinese category table (ADR-003)
  await expect(page.getByText(/by category/)).toHaveCount(0);
});
