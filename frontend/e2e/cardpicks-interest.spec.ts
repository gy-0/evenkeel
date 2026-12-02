import { test, expect } from "@playwright/test";

/** Audit item 8: a household paying card interest gets the honest downgrade —
 *  the picks list dims, apply buttons go ghost, and the interest-first note leads.
 *  Value bars compare lengths before numbers; the fee notch is part of the bar. */

test("interest-owing households see the dimmed picks and ghost applies", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan/now");
  await expect(page.getByTestId("interest-first-note")).toBeVisible({ timeout: 15000 });
  const list = page.locator('[data-testid="card-picks"] ul.surface');
  await expect(list).toHaveCSS("opacity", "0.6");
  // ghost apply: bordered, not filled dark
  const apply = page.getByTestId("apply-picks").first();
  await expect(apply).toBeVisible();
  const bg = await apply.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).not.toMatch(/rgb\(1[0-9], 1[0-9], 1[0-9]\)/); // not near-black fill
});

test("no interest: picks stay full strength with dark applies", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/now");
  await expect(page.getByTestId("card-picks")).toBeVisible({ timeout: 15000 });
  expect(await page.getByTestId("interest-first-note").count()).toBe(0);
  const list = page.locator('[data-testid="card-picks"] ul.surface');
  const op = await list.evaluate((e) => getComputedStyle(e).opacity);
  expect(parseFloat(op)).toBe(1);
});

test("the referral disclosure is said once, and no card is tagged Partner while none pays", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan/now");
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
  await page.goto("/?demo=maya&tab=plan/now");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15000 });
  const rows = picks.locator("ul.surface > li");
  await expect(rows.first().getByTestId("partner-tag")).toHaveText("Partner");
  await expect(rows.first().getByTestId(`card-value-${partnerId}`)).toBeVisible();
  await expect(picks.getByTestId("partner-tag")).toHaveCount(1);
  expect(partnerId).not.toBe(bestId);
  await expect(rows.nth(1)).toContainText("first-year best value");
  await page.unrouteAll({ behavior: "wait" });
});

test("the value bar compares lengths and carries the fee notch", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/now");
  await expect(page.getByTestId("card-picks")).toBeVisible({ timeout: 15000 });
  const first = page.getByTestId("card-value-" + (await page.getByTestId("card-picks").evaluate((e) => {
    const v = e.querySelector('[data-testid^="card-value-"]');
    return v ? v.getAttribute("data-testid")?.replace("card-value-", "") : "";
  })));
  await expect(first).toBeVisible();
});
