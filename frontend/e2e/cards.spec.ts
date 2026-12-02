import { expect, test } from "@playwright/test";
import { freshVisitor } from "./fresh";

/** Card recommendations in "What to do now": valued on the demo household's real spending.
 *  They moved with the 2026-11-29 IA restructure (7 flat views to 3 narrated ones) — cards are
 *  something you DO, so they live in "now" rather than the old credit screen, which redirected to track. */

freshVisitor();

test("credit screen shows card recommendations with values in cents", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=now#cards");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15_000 });
  // The best-value card is flagged, carries a first-year value, and the list is honest about its basis.
  await expect(picks.getByText(/best value/)).toBeVisible();
  await expect(picks.getByText(/real spending/)).toBeVisible();
  await expect(picks.getByText(/first year/).first()).toBeVisible();
  // Plain links to the issuer — no affiliate redirect, no middleman.
  await expect(picks.getByRole("link", { name: /issuer/ })).toBeVisible();
});

test("card picks explain themselves in Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=plan&view=now#cards");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15_000 });
  await expect(picks.getByText("按你的消费更划算的信用卡")).toBeVisible();
  await expect(picks.getByText(/批卡和具体条款以发卡行为准/)).toBeVisible();
});

test("a household paying card interest sees the balance-transfer fix with its savings", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan&view=now#cards");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15_000 });
  // Diego carries interest. Owner law: nobody is ever told to wait for a card — the answer IS a card.
  // The hero names the best balance-transfer card for him, with server-computed savings and a way to apply.
  const hero = page.getByTestId("bt-pick");
  await expect(hero).toBeVisible({ timeout: 10_000 });
  await expect(hero.getByText(/0% interest for \d+ months/)).toBeVisible();
  await expect(hero.getByText(/of interest saved/)).toBeVisible();
  await expect(hero.getByRole("link", { name: /apply/i }).or(hero.getByRole("button", { name: /apply/i }))).toBeVisible();
  // and nothing anywhere on the picks surface pushes him away from applying
  await expect(picks.getByText(/come back|wait until|余额清零|还清欠款再来看/i)).toHaveCount(0);
});
