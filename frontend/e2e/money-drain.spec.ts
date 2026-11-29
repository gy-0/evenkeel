import { test, expect } from "@playwright/test";

// MoneyDrain pins the leak timeline's structure in both languages; amounts come from the demo persona's
// server-computed cents, so the assertions read the rendered text rather than duplicating arithmetic.
for (const lang of ["en", "zh"] as const) {
  test(`money drain shows daily accumulation in ${lang}`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem("plainsight.lang", l), lang);
    await page.goto("/?demo=maya&tab=money/months");
    const drain = page.getByTestId("money-drain");
    await drain.scrollIntoViewIfNeeded();
    await expect(drain).toBeVisible();
    // The interest row is the big one for maya and must price its drip in cents, not "$0/day".
    const interest = page.getByTestId("drain-row-interest");
    await expect(interest).toBeVisible();
    await expect(interest).toContainText(lang === "zh" ? "/天" : "/day");
    await expect(interest).not.toContainText("$0");
    await expect(interest).toContainText("¢");
    // The smaller price-rise leak must not round away either.
    await expect(page.getByTestId("drain-row-price_up")).toContainText("¢");
    // Real-world equivalence uses template counts computed from cents.
    await expect(interest).toContainText(lang === "zh" ? "箱油" : "tanks of gas");
    // The combined bar distinguishes elapsed solid from the year's remainder.
    await expect(drain).toContainText(lang === "zh" ? "今年至今已漏" : "gone so far this year");
    await expect(drain.getByRole("img").first()).toBeVisible();
  });
}

test("money drain rows carry an accessible yearly summary", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  const interest = page.getByTestId("drain-row-interest");
  await interest.scrollIntoViewIfNeeded();
  const label = await interest.getByRole("img").getAttribute("aria-label");
  expect(label).toMatch(/leaked so far/);
  expect(label).toMatch(/\$287/);
});
