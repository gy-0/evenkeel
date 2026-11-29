import { expect, test } from "@playwright/test";

for (const zh of [false, true]) {
  test(`compare owned cards for one purchase, including a partially used cap (${zh ? "zh" : "en"})`, async ({page}) => {
    await page.goto("http://localhost:8765" + (zh ? "/zh/cards" : "/cards"));
    const open = page.locator("summary").filter({hasText: zh ? "这笔消费，用我已有的哪张卡" : "Which of my cards should I use"});
    await open.click();
    const wallet = page.getByRole("region", {name: zh ? "比较已有的卡" : "Compare my cards"});
    await wallet.getByLabel(zh ? "发卡地区" : "Card market").selectOption("ca");
    const add = wallet.getByLabel(zh ? "添加已有的卡" : "Add a card you own");
    await add.selectOption("bmo-cashback-mastercard");
    await add.selectOption("amex-gold-rewards-ca");
    await wallet.getByLabel(zh ? "消费金额" : "Purchase amount").fill("100.50");
    const rows = wallet.getByRole("listitem");
    await expect(rows.first()).toContainText("American Express Gold Rewards Card");
    await expect(rows.first()).toContainText("C$2.01");
    await expect(rows.last()).toContainText("C$0.50");
    // $90 earns 3%, the remaining $10.50 earns 0.5%; round only the final result.
    await wallet.getByLabel(zh ? "本期剩余可获加成" : "Eligible spend left").fill("90");
    await expect(rows.first()).toContainText("BMO CashBack Mastercard");
    await expect(rows.first()).toContainText("C$2.75");
    await wallet.getByLabel(zh ? "消费类别" : "Purchase category").selectOption("gas");
    await expect(rows.first()).toContainText("American Express Gold Rewards Card");
    await expect(wallet.getByRole("link")).toHaveCount(0);
    await expect(page).not.toHaveURL(/bmo|100.50/);
    await wallet.getByRole("button", {name: /BMO CashBack Mastercard/}).click();
    await expect(rows).toHaveCount(0);
    await page.reload();
    if (!await wallet.isVisible()) await open.click();
    await expect(wallet.getByLabel(zh ? "消费金额" : "Purchase amount")).toHaveValue("");
    await expect(wallet.getByRole("button", {name: /American Express/})).toHaveCount(0);
  });
}
