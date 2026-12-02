import { thinURL } from "./test-servers";
import { expect, test } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

// Thin-data states: what a first bank link actually returns (about 30 days of history).
// These run against the lane’s second backend, which serves the demo households truncated to 35 days
// (PLAINSIGHT_DEMO_HISTORY_DAYS, see playwright.config.ts). The numbers themselves are covered by
// backend/tests/test_safe_to_spend.py; these tests cover what the person sees.
test.use({ baseURL: thinURL });

test.beforeEach(async ({ page }) => {
  await page.context().clearCookies();
});

test("a thin first link counts estimated fixed bills instead of showing everything as spendable", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  const hero = page.getByTestId("safe-hero");
  await expect(hero).toBeVisible({ timeout: 15_000 });
  // The regression this guards: bills used to read $0 and nearly all cash showed as safe to spend.
  await expect(hero).not.toContainText("bills $0");
  await expect(hero).toContainText("estimate");
  await expect(hero).toContainText("counted as monthly until they repeat");
});

test("thin data labels estimated bills in the ribbon and explains the asterisk", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByText(/fixed costs estimated from a single charge/)).toBeVisible({ timeout: 15_000 });
  // Rent rides the water as an estimated buoy, and opening its day shows the asterisk, not a blank month.
  // On the lowest day the low flag stands over the buoy and opens the same day, so press the buoy from the keyboard.
  const buoy = page.getByRole("button", { name: /\(estimate\)/ }).first();
  await buoy.focus();
  await buoy.press("Enter");
  const detail = page.getByRole("region", { name: "The next two weeks" }).locator('[aria-live="polite"]');
  await expect(detail.getByText(/single-charge estimate/)).toBeVisible();
  await expect(detail.locator("[data-amount]", { hasText: "*" }).first()).toBeVisible();
});

test("thin data in Chinese: estimate copy is Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-hero")).toContainText("保守计入", { timeout: 15_000 });
  await expect(page.getByText(/按单次扣款保守估计的固定开支/)).toBeVisible();
});

test("thin data never offers to move idle cash out of checking", async ({ page }) => {
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await expect(page.getByTestId("safe-hero")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Put idle checking cash to work")).toHaveCount(0);
  await expect(page.getByText("让活期闲置现金开始生息")).toHaveCount(0);
});

test("the safe breakdown explains which bills are estimates", async ({ page }) => {
  // The copy this guards is tied to cushion_source "auto" at 1.5 months — the undecided-history state.
  // Whether thin history lands there depends on where today falls inside Maya's pay cycle (a confirmed
  // paycheck rhythm needs a median gap inside the fortnight band, and holiday-shifted gaps drift out),
  // so the test pins the state itself and asserts the rendering. The backend's own calendar arithmetic
  // is covered in backend/tests/test_safe_to_spend.py.
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    const s = o.cash.safe;
    if (!(s.assumed_cents > 0)) s.assumed_cents = Math.round(s.bills_cents * 0.6);
    s.cushion_months = 1.5; s.cushion_source = "auto"; s.irregular = false;
    await route.fulfill({ response: res, json: o });
  });
  await page.goto("/?demo=maya");
  await page.getByTestId("cash-planning").locator(":scope > summary").click();
  await page.getByTestId("safe-figure").click();
  await expect(page.getByText(/of this is fixed costs estimated from single charges/).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Too little history to tell how steady income is/).first()).toBeVisible();
});
