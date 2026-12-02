import { expect, test, type Page } from "@playwright/test";

type Overview = { net_worth: { net_cents: number; daily: { date: string; net_cents: number }[] }; accounts: { institution_id?: string; group: string; balance_cents: number | null }[] };

const usd = (cents: number) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: Math.abs(cents) % 100 ? 2 : 0, maximumFractionDigits: 2 });

async function openMaya(page: Page, path = "/?demo=maya&tab=home"): Promise<Overview> {
  const res = page.waitForResponse((r) => r.url().endsWith("/api/overview") && r.request().method() === "POST");
  await page.goto(path);
  const d = (await (await res).json()) as Overview;
  await page.keyboard.press("Escape").catch(() => {});
  await expect(page.getByTestId("net-change")).toBeVisible();
  return d;
}

test.use({ reducedMotion: "reduce" });

test("the change beside net worth is the daily series' own first and last day, per range", async ({ page }) => {
  const d = await openMaya(page);
  const daily = d.net_worth.daily;
  expect(daily[daily.length - 1].net_cents).toBe(d.net_worth.net_cents);
  const change = page.getByTestId("net-change");
  const year = daily.slice(-366);
  await expect(change).toContainText(usd(Math.abs(year[year.length - 1].net_cents - year[0].net_cents)));
  await expect(change).toContainText("past year");
  // The range is picked in the full chart, and Today's change follows it.
  await page.getByTestId("net-worth-spark").click();
  await page.getByTestId("net-worth-dialog").getByRole("button", { name: "1M", exact: true }).click();
  await page.keyboard.press("Escape");
  const month = daily.slice(-31);
  await expect(change).toContainText(usd(Math.abs(month[month.length - 1].net_cents - month[0].net_cents)));
  await expect(change).toContainText("past month");
});

test("the trend is a small card on Today; the full curve opens on demand and follows the pointer", async ({ page }) => {
  const d = await openMaya(page);
  const spark = (await page.getByTestId("net-worth-spark").boundingBox())!;
  expect(spark.height).toBeLessThan(130);
  await page.getByTestId("net-worth-spark").click();
  const dialog = page.getByTestId("net-worth-dialog");
  const chart = dialog.getByRole("img");
  // Keyboard: Home is the range's first day, exactly.
  await chart.focus();
  await page.keyboard.press("Home");
  const first = d.net_worth.daily.slice(-366)[0];
  await expect(page.getByTestId("net-worth-dialog-amount")).toHaveText(usd(first.net_cents));
  await expect(page.getByTestId("net-worth-dialog-change")).toContainText("as of");
  await expect(page.getByTestId("position-amount")).toHaveText(usd(d.net_worth.net_cents));
  await page.keyboard.press("End");
  await expect(page.getByTestId("net-worth-dialog-amount")).toHaveText(usd(d.net_worth.net_cents));
  // Pointer: a day in the middle shows that day's figure, which is one of the series' own values.
  await chart.hover({ position: { x: 200, y: 40 } });
  await expect(page.getByTestId("net-worth-dialog-change")).toContainText("as of");
  const shown = await page.getByTestId("net-worth-dialog-amount").innerText();
  expect(d.net_worth.daily.map((p) => usd(p.net_cents))).toContain(shown);
});

test("the bank strip measures assets only: one segment per bank holding cash or investments", async ({ page }) => {
  const d = await openMaya(page);
  const holders = new Set(d.accounts.filter((a) => (a.group === "cash" || a.group === "investments") && (a.balance_cents ?? 0) > 0).map((a) => a.institution_id));
  await expect(page.getByTestId("bank-strip").locator("span")).toHaveCount(holders.size);
});

test.describe("phone, Chinese", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("range buttons stay on one line and nothing scrolls sideways", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
    await openMaya(page);
    await page.getByTestId("net-worth-spark-mini").click();
    for (const b of await page.getByRole("group", { name: "时间范围" }).getByRole("button").all()) {
      const h = (await b.boundingBox())!.height;
      expect(h).toBeLessThan(40);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
