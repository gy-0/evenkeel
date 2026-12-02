import { test, expect, type Page } from "@playwright/test";

/** The transactions heat calendar: every square is the sum of that day's spending rows (transfers and card
 *  payments left out, main currency only), and tapping it lands on that day's group in the list. */

type T = { date: string; amount_cents: number; category: string; subcategory?: string; currency?: string | null };
type D = { as_of: string; currency: string; transactions: T[] };

async function open(page: Page, lang: "en" | "zh" = "en") {
  let d: D | null = null;
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    d = await response.json();
    await route.fulfill({ response, json: d });
  });
  if (lang === "zh") await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=money/transactions");
  // attached, not visible: on a phone the calendar waits behind its button in the search row
  await expect(page.getByTestId("spend-calendar")).toBeAttached({ timeout: 15000 });
  return d as unknown as D;
}

const neutral = (t: T) => t.category === "TRANSFER_IN" || t.category === "TRANSFER_OUT" || t.subcategory === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT";

test("each square adds up the day's spending rows to the cent", async ({ page }) => {
  const d = await open(page);
  const cells = page.getByTestId("spend-calendar").locator("[data-day]");
  const n = await cells.count();
  expect(n).toBeGreaterThan(20);
  let nonZero = 0;
  for (let i = 0; i < n; i++) {
    const date = (await cells.nth(i).getAttribute("data-day"))!;
    const cents = Number(await cells.nth(i).getAttribute("data-cents"));
    const expected = d.transactions
      .filter(t => t.date === date && !neutral(t) && t.amount_cents < 0)
      .filter(t => (t.currency === undefined ? d.currency : t.currency) === d.currency)
      .reduce((s, t) => s - t.amount_cents, 0);
    expect(cents, date).toBe(expected);
    if (cents > 0) nonZero++;
    expect(date <= d.as_of).toBe(true);
  }
  expect(nonZero).toBeGreaterThan(5);
});

test("tapping a square brings that day's transactions into view", async ({ page }) => {
  await open(page);
  const cells = page.getByTestId("spend-calendar").locator("[data-day]:not([disabled])");
  const first = cells.first(); // the oldest spending day, usually past the first 60 rows
  const date = (await first.getAttribute("data-day"))!;
  await first.click();
  const group = page.locator(`#day-${date}`);
  await expect(group).toBeInViewport();
  await expect(first).toHaveAttribute("aria-pressed", "true");
});

test("a search that hides the day is cleared when the day is tapped", async ({ page }) => {
  await open(page);
  await page.getByLabel("Search transactions").fill("zzzz-no-such-merchant");
  const cell = page.getByTestId("spend-calendar").locator("[data-day]:not([disabled])").last();
  const date = (await cell.getAttribute("data-day"))!;
  await cell.click();
  await expect(page.getByLabel("Search transactions")).toHaveValue("");
  await expect(page.locator(`#day-${date}`)).toBeInViewport();
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("the calendar fits a phone in Chinese", async ({ page }) => {
    await open(page, "zh");
    const cal = page.getByTestId("spend-calendar");
    // on a phone the rows start high: the calendar waits behind a button in the search row
    await expect(cal).toBeHidden();
    const toggle = page.getByRole("button", { name: "每天花了多少" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(cal.getByRole("heading", { name: "每天花了多少" })).toBeVisible();
    const box = (await cal.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(375);
    expect(box.height).toBeLessThan(360);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const cell = cal.locator("[data-day]:not([disabled])").first();
    const date = (await cell.getAttribute("data-day"))!;
    await cell.click();
    await expect(page.locator(`#day-${date}`)).toBeInViewport();
  });
});
