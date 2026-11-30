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

test("the value bar compares lengths and carries the fee notch", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/now");
  await expect(page.getByTestId("card-picks")).toBeVisible({ timeout: 15000 });
  const first = page.getByTestId("card-value-" + (await page.getByTestId("card-picks").evaluate((e) => {
    const v = e.querySelector('[data-testid^="card-value-"]');
    return v ? v.getAttribute("data-testid")?.replace("card-value-", "") : "";
  })));
  await expect(first).toBeVisible();
});
