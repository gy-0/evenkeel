import { expect, test, type Page } from "@playwright/test";
import type { Forecast } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

const days: Forecast["days"] = [
  { date: "2026-04-01", cents: 25000, events: [] },
  { date: "2026-04-02", cents: 19001, events: [
    { label: "Phone", cents: -1900, kind: "bill", assumed: true },
    { label: "Internet", cents: -3000, kind: "bill" },
    { label: "Paycheck", cents: 4000, kind: "income" },
    { label: "Visa", cents: -5099, kind: "card_payment" },
  ] },
  { date: "2026-04-03", cents: 19001, events: [] },
];

async function forecast(page: Page, rows: Forecast["days"]) {
  await page.route("**/api/overview", async route => {
    const response = await route.fetch();
    const overview = await response.json();
    overview.as_of = days[0].date;
    overview.forecast.days = rows;
    await route.fulfill({ response, json: overview });
  });
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
}

test("inspect the first closing low, all events and the opening balance by keyboard", async ({ page }) => {
  await forecast(page, days);
  const region = page.getByRole("region", { name: "Cash forecast", exact: true });
  const low = region.getByRole("button", { name: /Lowest projected balance/ });
  await expect(low).toContainText("$190.01");
  await low.focus();
  await page.keyboard.press("Enter");
  await expect(low).toHaveAttribute("aria-expanded", "true");
  const detail = region.locator('[aria-live="polite"]');
  await expect(detail).toContainText("Apr 2 · Projected closing cash");
  await expect(detail).toContainText("Visa");
  await expect(detail).toContainText("−$50.99");
  await expect(detail).toContainText("single-charge estimate");
  await expect(detail).toContainText("before income arrives");
  await region.getByRole("button", { name: "Inspect cash for Apr 1" }).click();
  await expect(detail).toContainText("Starting cash");
  await expect(detail).toContainText("$250");
  await region.getByRole("button", { name: "Inspect cash for Apr 3" }).click();
  await expect(detail).toContainText("No inflows or payments are forecast for this day.");
});

test("a quiet forecast shows the actual covered date and no invented low", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await forecast(page, days.map(d => ({ ...d, cents: 25000, events: [] })));
  const region = page.getByRole("region", { name: "现金预测" });
  await expect(region).toContainText("截至4月3日，没有预计收支");
  await expect(region).toContainText("$250");
  await expect(region.getByRole("button", { name: /最低点/ })).toHaveCount(0);
  await expect(region.getByTestId("ribbon-scroll")).toHaveCount(0);
});
