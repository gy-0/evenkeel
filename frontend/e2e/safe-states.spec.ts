import { expect, test } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

// Safe to spend for someone with little cash: the cushion is a target, never a debt. Zero while it fills; negative only
// for a real shortfall (bills before payday that the cash can't cover).
const withSafe = (patch: Record<string, unknown>) => async (route: import("@playwright/test").Route) => {
  const res = await route.fetch();
  const o = await res.json();
  o.cash.safe = { ...o.cash.safe, ...patch };
  o.cash.free_cents = o.cash.safe.cents;
  await route.fulfill({ response: res, json: o });
};

test("a cushion that cash can't fill reads $0 with progress, not a negative number", async ({ page }) => {
  await page.route("**/api/overview", withSafe({ cents: 0, cash_cents: 14000, bills_cents: 0, tax_cents: 0, cushion_cents: 14000,
    cushion_target_cents: 160000, shortfall: false, per_day_cents: 0 }));
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-figure")).toHaveText("$0");
  const box = page.getByTestId("safe-cushion-building");
  await expect(box).toContainText("$140 left goes toward your $1,600 cushion");
  await expect(box.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "14000");
  await expect(page.getByTestId("safe-shortfall")).toHaveCount(0);
});

test("a real shortfall says what's short and why", async ({ page }) => {
  await page.route("**/api/overview", withSafe({ cents: -146000, cash_cents: 14000, bills_cents: 160000, tax_cents: 0, cushion_cents: 0,
    cushion_target_cents: 160000, shortfall: true, per_day_cents: 0 }));
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-figure")).toHaveText("−$1,460");
  await expect(page.getByTestId("safe-shortfall")).toContainText("$1,460 more than your cash");
  await expect(page.getByText(/coming out of your cushion/)).toHaveCount(0);
});

test("in Chinese the filling cushion is explained in Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.route("**/api/overview", withSafe({ cents: 0, cash_cents: 14000, bills_cents: 0, tax_cents: 0, cushion_cents: 14000,
    cushion_target_cents: 160000, shortfall: false, per_day_cents: 0 }));
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-cushion-building")).toContainText("目标是 $1,600");
});
