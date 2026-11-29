import { expect, test } from "@playwright/test";

for (const width of [375, 1440]) for (const lang of ["en", "zh"]) {
  test(`Pricing worksheet opens the sample: ${lang}, ${width}px`, async ({ page }) => {
    const zh = lang === "zh";
    await page.setViewportSize({ width, height: 900 });
    await page.goto(zh ? "/zh#pricing" : "/#pricing");
    const sample = page.getByRole("article", { name: zh ? "七月的收支怎么算？" : "What counted in July?" });
    await sample.scrollIntoViewIfNeeded();
    await expect(sample).toContainText(zh ? "还款是偿还欠款" : "Paying the card settles the balance");
    await expect(sample).toContainText(zh ? "不计入劳动收入" : "a refund, not earned income");
    await expect(sample).toContainText(zh ? "可打印的月结核对表" : "printable worksheet");
    for (const amount of ["$1,594.18", "$64.18", "$4,800", "$4,470.13"]) await expect(sample.getByText(amount, { exact: true })).toBeVisible();
    expect(await sample.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await sample.getByRole("link").click();
    await expect(page.getByTestId("monthly-close").getByRole("table").first()).toBeVisible();
  });
}
