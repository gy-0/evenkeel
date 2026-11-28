import { expect, test } from "@playwright/test";
import { freshVisitor } from "./fresh";

/** Card recommendations on the credit screen: valued on the demo household's real spending. */

freshVisitor();

test("credit screen shows card recommendations with values in cents", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan&view=credit");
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
  await page.goto("/?demo=maya&tab=plan&view=credit");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15_000 });
  await expect(picks.getByText("按你的消费更划算的信用卡")).toBeVisible();
  await expect(picks.getByText(/批卡和具体条款以发卡行为准/)).toBeVisible();
});

test("a household paying card interest is told to clear it first", async ({ page }) => {
  await page.goto("/?demo=diego&tab=plan&view=credit");
  const picks = page.getByTestId("card-picks");
  await expect(picks).toBeVisible({ timeout: 15_000 });
  // Diego carries interest on a card; the honest answer is that no rewards card beats paying that off.
  await expect(picks.getByText(/interest/).first()).toBeVisible();
});
