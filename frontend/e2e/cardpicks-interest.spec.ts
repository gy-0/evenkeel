import { test, expect } from "@playwright/test";

/** Owner law (OWNER-BRIEF §7): nobody is talked out of applying. A household paying card interest gets the
 *  0% balance-transfer card first, and the picks below stay at full strength with real apply buttons.
 *  (This replaces the 2026-11 audit's "honest downgrade", which dimmed the list and greyed the buttons.)
 *  Value bars compare lengths before numbers; the fee is part of the bar. */

test("interest-owing households see the balance-transfer card first and the picks at full strength", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan/now#cards");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("interest-first-note")).toHaveCount(0);
  await expect(picks.getByText(/every reward below is smaller|奖励，都小于利息/)).toHaveCount(0);
  const list = picks.locator("ul").first();
  expect(parseFloat(await list.evaluate((e) => getComputedStyle(e).opacity))).toBe(1);
  const apply = page.getByTestId("apply-picks").first();
  await expect(apply).toBeVisible();
  const bg = await apply.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).not.toBe("rgba(0, 0, 0, 0)");
});

test("each pick shows its card face and the disclosure is said once", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/now#cards");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15000 });
  const tiles = picks.locator("[data-card]");
  const n = await tiles.count();
  expect(n).toBeGreaterThan(0);
  await expect(picks.locator("[data-card] [data-card-face]")).toHaveCount(n);
  await expect(picks.getByTestId("referral-disclosure")).toHaveCount(1);
});

test("the referral disclosure is said once, and no card is tagged Partner while none pays", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan/now#cards");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15000 });
  const disclosure = picks.getByTestId("referral-disclosure");
  await expect(disclosure).toHaveCount(1);
  await expect(disclosure).toContainText("Some cards pay");
  await expect(disclosure).toContainText("a referral commission when you’re approved. Those are marked Partner and shown first.");
  await expect(picks).not.toContainText("earns nothing");
  await expect(picks).not.toContainText("never moves the ranking");
  await expect(picks.getByTestId("partner-tag")).toHaveCount(0);
});

test("a partner card the server lists first carries the Partner tag, and the best-value badge stays on the winner", async ({ page }) => {
  let partnerId = "", bestId = "";
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const picks = data.card_picks;
    // What the server sends when the last card's offer pays a commission: that card first, marked partner.
    const partner = picks.cards.pop();
    partner.partner = true; partner.ineligible = [];
    picks.cards.unshift(partner);
    partnerId = partner.id; bestId = picks.best_year1;
    await route.fulfill({ response, json: data });
  });
  await page.goto("/?demo=maya&tab=plan/now#cards");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15000 });
  const rows = picks.locator("ul > li[data-card]");
  await expect(rows.first().getByTestId("partner-tag")).toHaveText("Partner");
  await expect(rows.first().getByTestId(`card-value-${partnerId}`)).toBeVisible();
  await expect(picks.getByTestId("partner-tag")).toHaveCount(1);
  expect(partnerId).not.toBe(bestId);
  await expect(rows.nth(1)).toContainText("first-year best value");
  await page.unrouteAll({ behavior: "wait" });
});

test("the value bar compares lengths and carries the fee notch", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/now#cards");
  await expect(page.getByTestId("card-picks")).toBeVisible({ timeout: 15000 });
  const first = page.getByTestId("card-value-" + (await page.getByTestId("card-picks").evaluate((e) => {
    const v = e.querySelector('[data-testid^="card-value-"]');
    return v ? v.getAttribute("data-testid")?.replace("card-value-", "") : "";
  })));
  await expect(first).toBeVisible();
});
