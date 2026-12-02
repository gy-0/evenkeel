import { expect, test } from "@playwright/test";
import { SITE } from "../src/brand";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

for (const zh of [false, true]) {
  test(`Plan compares ongoing net value and copies only a public invitation (${zh ? "ZH" : "EN"})`, async ({ page }) => {
    await page.addInitScript(zh => {
      localStorage.setItem("plainsight.lang", zh ? "zh" : "en");
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (s: string) => { document.documentElement.dataset.invitation = s; } } });
    }, zh);
    let ongoingId = "";
    await page.route("**/api/overview", async route => {
      const response = await route.fetch();
      const data: Overview = await response.json();
      const picks = data.card_picks!;
      // Deliberately use a different winner than the first-year leader.
      const ongoing = picks.cards[1];
      ongoingId = ongoing.id;
      ongoing.ineligible = [];
      ongoing.name = "Ongoing test card";
      ongoing.value_annual_cents = 32100;
      picks.best_ongoing = ongoing.id;
      picks.foregone_annual_cents = 12300;
      await route.fulfill({ response, json: data });
    });
    await page.goto("/?demo=maya&tab=plan&view=now&b=4678&ref=private#cards");
    const comparison = page.getByTestId("ongoing-comparison");
    await expect(comparison).toContainText("Ongoing test card");
    await expect(comparison).toContainText("$321");
    await expect(comparison).toContainText("$123");
    await expect(comparison).toContainText("1%");
    // The referral disclosure is said once for the whole section, above every apply button, and it is
    // true whether or not any card pays a commission today.
    const disclosure = page.getByTestId("card-picks").getByTestId("referral-disclosure");
    await expect(disclosure).toHaveCount(1);
    await expect(disclosure).toContainText(zh ? "部分卡在你获批后会付给" : "Some cards pay");
    await expect(disclosure).toContainText(zh ? "这些卡标有“合作”，排在前面。" : "Those are marked Partner and shown first.");
    await expect(disclosure).toContainText(zh ? "不代表获批" : "does not submit an application");
    await expect(page.getByTestId("card-picks")).not.toContainText(zh ? "目前不从任何申请获得收入" : "earns nothing");
    await expect(comparison.getByRole("link")).toHaveAttribute("href", `/api/cards/go/${ongoingId}?surface=picks_ongoing`);
    await page.getByRole("button", { name: zh ? "复制邀请" : "Copy invitation" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-invitation", zh
      ? "按自己的日常消费比较信用卡：" + SITE + "/zh/cards"
      : "Compare cards for your own everyday spending: " + SITE + "/cards");
  });
}
