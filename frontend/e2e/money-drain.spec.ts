import { test, expect } from "@playwright/test";

// MoneyDrain pins the leak timeline's structure in both languages; amounts come from the demo persona's
// server-computed cents, so the assertions read the rendered text rather than duplicating arithmetic.
for (const lang of ["en", "zh"] as const) {
  test(`money drain shows daily accumulation in ${lang}`, async ({ page }) => {
    // The drip follows the card balance on the day: under a dollar it reads in cents, over it in dollars.
    const yearly: Record<string, number> = {};
    await page.route("**/api/overview", async (route) => {
      const response = await route.fetch();
      const d = await response.json();
      for (const i of d.review.leaks.items as { kind: string; yearly_cents: number }[]) yearly[i.kind] = i.yearly_cents;
      await route.fulfill({ response, json: d });
    });
    await page.addInitScript((l) => localStorage.setItem("plainsight.lang", l), lang);
    await page.goto("/?demo=maya&tab=money/months#leaks");
    const drain = page.getByTestId("money-drain");
    await drain.scrollIntoViewIfNeeded();
    await expect(drain).toBeVisible();
    // The interest row is the big one for maya and must price its drip in cents, not "$0/day".
    const interest = page.getByTestId("drain-row-interest");
    await expect(interest).toBeVisible();
    await expect(interest).toContainText(lang === "zh" ? "/天" : "/day");
    await expect(interest).not.toContainText("$0");
    const drip = (kind: string) => (yearly[kind] / 365 < 95 ? /\d+¢/ : /\$[1-9][\d,]*/);
    await expect(interest).toContainText(drip("interest"));
    // The smaller price-rise leak must not round away either.
    await expect(page.getByTestId("drain-row-price_up")).toContainText(drip("price_up"));
    // Real-world equivalence uses template counts computed from cents.
    await expect(interest).toContainText(lang === "zh" ? "箱油" : "tanks of gas");
    // The combined bar distinguishes elapsed solid from the year's remainder.
    await expect(drain).toContainText(lang === "zh" ? "今年至今已漏" : "gone so far this year");
    await expect(drain.getByRole("img").first()).toBeVisible();
  });
}

test("money drain rows carry an accessible yearly summary", async ({ page }) => {
  // The yearly figure follows the card balance on the day, so read it from the server's leak, not a constant.
  let yearly = 0;
  await page.route("**/api/overview", async (route) => {
    const response = await route.fetch();
    const d = await response.json();
    yearly = d.review.leaks.items.find((i: { kind: string }) => i.kind === "interest").yearly_cents;
    await route.fulfill({ response, json: d });
  });
  await page.goto("/?demo=maya&tab=money/months#leaks");
  const interest = page.getByTestId("drain-row-interest");
  await interest.scrollIntoViewIfNeeded();
  const label = await interest.getByRole("img").getAttribute("aria-label");
  expect(yearly).toBeGreaterThan(0);
  expect(label).toMatch(/leaked so far/);
  expect(label).toContain(`about $${Math.round(yearly / 100).toLocaleString("en-US")} for the year`);
});
