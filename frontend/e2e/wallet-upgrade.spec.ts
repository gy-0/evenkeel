import { expect, test } from "@playwright/test";
import type { CardPick } from "../src/api";

for (const zh of [false, true]) {
  test(`compare first-year and long-term card values (${zh ? "ZH" : "EN"})`, async ({ page }) => {
    const response = page.waitForResponse(r => r.url().endsWith("/api/cards/match") && r.request().method() === "POST");
    await page.goto(`${zh ? "/zh" : ""}/cards?c=us&g=450&d=200&o=700`);
    const result: { cards: CardPick[]; best_ongoing: string; best_year1: string } = await (await response).json();
    const results = page.getByTestId("match-results");
    const links = results.locator('a[href*="/cards/"]:not([href*="/api/"])');
    const prefix = zh ? "/zh/cards/" : "/cards/";
    await expect(links.first()).toHaveAttribute("href", prefix + result.best_year1);
    await results.getByRole("radio", { name: zh ? "第一年" : "First year", exact: true }).press("ArrowRight");
    await expect(results.getByRole("radio", { name: zh ? "之后每年" : "Later years" })).toBeChecked();
    await expect(links.first()).toHaveAttribute("href", prefix + result.best_ongoing);
    const winner = result.cards.find(c => c.id === result.best_ongoing)!;
    const label = results.getByText(zh ? "之后每年净值" : "ongoing yearly net value", { exact: true });
    await expect(label.locator("..")).toContainText("$" + (winner.value_annual_cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 }));
    // Every computed card appears — the list shows the whole answer, never a quiet top-five.
    const alternatives = result.cards.filter(c => c.id !== winner.id).sort((a,b) => b.value_annual_cents - a.value_annual_cents);
    await expect(results.getByRole("listitem").locator('a[href^="' + prefix + '"]')).toHaveText(alternatives.map(c => c.name));
    await results.getByRole("radio", { checked: true }).press("ArrowLeft");
    await expect(links.first()).toHaveAttribute("href", prefix + result.best_year1);
  });
}
