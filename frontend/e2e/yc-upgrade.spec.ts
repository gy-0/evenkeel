import { expect, test } from "@playwright/test";

const SAMPLE_ALIPAY = [
  "支付宝支付账单明细",
  "起始时间：[2026-11-01 00:00:00]    终止时间：[2026-11-30 23:59:59]",
  "共3笔记录",
  "收入：1笔 5000.00元",
  "支出：1笔 128.00元",
  "不计收支：1笔 1000.00元",
  "------------------------------------------------------------------------------------",
  "交易时间,交易分类,交易对方,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注",
  "2026-11-28 12:30:00,餐饮美食,星巴克,拿铁,支出,128.00,余额宝,交易成功,ALI001,,",
  "2026-11-20 09:00:00,收入,设计客户,项目尾款,收入,5000.00,余额,交易成功,ALI002,,",
  "2026-11-18 18:00:00,投资理财,余额宝,余额宝转入,不计收支,1000.00,招商银行,交易成功,ALI003,,",
].join("\n");

test("landing page Ask prompt pills interactively trigger live answers and pricing ROI strip renders cleanly", async ({ page }) => {
  await page.goto("/");
  const pill = page.getByTestId("ask-demo-pill-4");
  await pill.scrollIntoViewIfNeeded();
  await pill.click();
  await expect(page.locator("#ask-demo")).toContainText("Pay the card or save first?");
  await expect(page.getByTestId("pricing-roi-strip")).toBeVisible();
});

test("Today supports click-to-trace net worth and Personal CFO Earn & save monetization cockpit", async ({ page }) => {
  await page.goto("/?demo=maya&tab=home");
  const pos = page.getByTestId("position-amount");
  await expect(pos).toBeVisible();
  await pos.click();
  await expect(page.getByTestId("networth-trace")).toBeVisible();

  const earnTab = page.getByTestId("cfo-tab-earn");
  await expect(earnTab).toBeVisible();
  await earnTab.click();
  const panel = page.getByTestId("cfo-earn-panel");
  await expect(panel).toBeVisible();
  await expect(panel.locator('a[href^="/api/offers/go/"]').first()).toBeVisible();
  await expect(panel.locator('a[href^="/api/perks/go/"]').first()).toBeVisible();
});

test("Plan hosts the full Wealth Offers Hub and Year-End Tax Pack", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/now#cards");
  await expect(page.getByTestId("wealth-offers-hub")).toBeVisible();
  await expect(page.getByTestId("yield-offers-section")).toBeVisible();
  await expect(page.getByTestId("merchant-perks-section")).toBeVisible();

  await page.goto("/?demo=maya&tab=plan/whatif#assumptions");
  await expect(page.getByTestId("tax-pack-panel")).toBeVisible();
  await expect(page.getByTestId("tax-pack-export")).toBeVisible();
});

test("Cross-Border Bill Studio imports Alipay CSV and opens it in the full interactive CNY ledger", async ({ page }) => {
  await page.goto("/?demo=maya&tab=settings");
  const input = page.getByTestId("alipay-import-input");
  await input.setInputFiles({
    name: "alipay-demo.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(SAMPLE_ALIPAY, "utf-8"),
  });
  await expect(page.getByTestId("wechat-import-result")).toBeVisible();
  await expect(page.getByTestId("open-imported-ledger")).toBeVisible();
  await page.getByTestId("open-imported-ledger").click();
  await expect(page.getByTestId("home-recent")).toBeVisible();
  await expect(page.getByTestId("home-recent")).toContainText("星巴克");
});

test("Mobile 375px layout has zero horizontal overflow across upgraded surfaces in EN & ZH", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const url of ["/", "/?demo=maya&tab=home", "/?demo=maya&tab=plan/now#cards", "/?demo=maya&tab=plan/whatif#assumptions"]) {
    await page.goto(url);
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `overflow on ${url}`).toBeLessThanOrEqual(1);
  }
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=home");
  await page.waitForTimeout(300);
  const zhOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(zhOverflow).toBeLessThanOrEqual(1);
});
