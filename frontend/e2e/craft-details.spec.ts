import { test, expect } from "@playwright/test";

test("switching months moves the flow bar from last month's widths instead of regrowing it from zero", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  // the month not on show (early in a month the brief opens on the month just ended, not the newest one)
  const other = page.getByRole("group", { name: "Select month" }).locator('button[aria-pressed="false"]').first();
  await expect(other).toBeVisible();
  const seg = page.locator('[title^="Essentials:"]').first();
  await expect(seg).toBeVisible();
  // the segment is drawn at its width from the first frame: no grow-from-zero on a page people open daily
  expect(await seg.evaluate((e) => getComputedStyle(e).transform)).toBe("none");
  await seg.evaluate((e) => { (e as HTMLElement).dataset.probe = "same"; });
  const before = await seg.getAttribute("title");
  await other.click();
  await expect(seg).not.toHaveAttribute("title", before!);
  // same element (not remounted), so the change itself is what animates
  await expect(page.locator('[title^="Essentials:"][data-probe="same"]')).toHaveCount(1);
  const pct = page.locator('[title^="Essentials:"] span').first();
  if (await pct.count()) expect(parseFloat(await pct.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(12);
});

test("the monthly brief's sections are simply there: no fade-up on every visit", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  const heading = page.getByRole("heading", { name: "Where every dollar went" });
  await expect(heading).toBeVisible();
  await expect(page.locator(".reveal")).toHaveCount(0);
  expect(await heading.evaluate((e) => getComputedStyle(e.closest("section")!).opacity)).toBe("1");
});

test("Today: a pending amount reads as not yet posted, in lighter ink with a dashed underline", async ({ page }) => {
  await page.goto("/?demo=maya");
  const recent = page.getByTestId("home-recent");
  await expect(recent.locator("li").first()).toBeVisible();
  const pendingRow = recent.locator("li", { hasText: "Pending" }).first();
  test.skip(!(await pendingRow.count()), "no pending charge in today's demo data");
  const amount = pendingRow.locator(".tnum.font-semibold").first();
  expect(await amount.evaluate((e) => getComputedStyle(e).textDecorationStyle)).toBe("dashed");
  const posted = recent.locator("li", { hasNotText: "Pending" }).first().locator(".tnum.font-semibold").first();
  expect(await posted.evaluate((e) => getComputedStyle(e).textDecorationLine)).toBe("none");
});
