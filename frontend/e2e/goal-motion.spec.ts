import { test, expect } from "@playwright/test";

// Pattern f/h: a tapped suggestion flies into its place in the goal list; removing a goal slides the rest over.
test("a suggested cap flies from its tile into the goal list", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/track");
  const tile = page.getByRole("button", { name: /Dining|Eating out|Food/ }).first();
  await expect(tile).toBeVisible();
  const from = (await tile.boundingBox())!;
  const label = await tile.locator("span.font-semibold").first().innerText();
  await tile.click();
  const card = page.getByTestId("goals").locator("li[data-goal]").filter({ hasText: label });
  await expect(card).toBeVisible();
  // early in the flight the card is still near the tile it came from, and it is mid-transform
  const early = await card.evaluate((e) => getComputedStyle(e).transform);
  expect(early).not.toBe("none");
  // and it settles exactly in place
  await expect.poll(() => card.evaluate((e) => getComputedStyle(e).transform)).toBe("none");
  const to = (await card.boundingBox())!;
  expect(Math.abs(to.x - from.x) + Math.abs(to.y - from.y)).toBeGreaterThan(1);
});

test("removing a goal slides the next one into its place", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/track");
  const tiles = page.getByTestId("goals").locator("section ul button");
  await tiles.nth(0).click();
  await expect(page.getByTestId("goals").locator("li[data-goal]")).toHaveCount(1);
  await page.getByTestId("goals").getByRole("button", { name: "Ask for a goal" }).waitFor();
  // add a second through the same path: reload shows suggestions only while empty, so seed two via storage
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => /goal/i.test(x))!;
    const g = JSON.parse(localStorage.getItem(k)!);
    localStorage.setItem(k, JSON.stringify([...g, { ...g[0], id: "second", label: "Shopping", cents: 40000 }]));
  });
  await page.reload();
  const cards = page.getByTestId("goals").locator("li[data-goal]");
  await expect(cards).toHaveCount(2);
  const firstBox = (await cards.nth(0).boundingBox())!;
  await cards.nth(0).getByRole("button", { name: /^Remove/ }).click();
  await expect(cards).toHaveCount(1);
  // the remaining card starts from where it was and moves into the freed slot
  const moving = await cards.nth(0).evaluate((e) => getComputedStyle(e).transform);
  expect(moving).not.toBe("none");
  await expect.poll(() => cards.nth(0).evaluate((e) => getComputedStyle(e).transform)).toBe("none");
  const end = (await cards.nth(0).boundingBox())!;
  expect(Math.round(end.x)).toBe(Math.round(firstBox.x));
});
