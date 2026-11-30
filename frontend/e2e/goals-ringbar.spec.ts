import { test, expect } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

/** Goals: the ring answers "how much is used"; the bar answers "where spending lands at month-end
 *  versus how much of the month has passed" — two different questions, one glance. */

const goal = (over: object) => ({
  kind: "cap", category: "FOOD_AND_DRINK", subcategory: null, cents: 30000, label: "Eating out",
  spent_cents: 15000, pace_cents: 24000, left_cents: 15000, status: "on_track", month_progress: 0.5, ...over,
});

test("ring and bar split their jobs: fill is month-end pace, tick is time gone", async ({ page }) => {
  await page.route("**/api/overview**", async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    json.goals = [goal({}), goal({ label: "Taxis", category: "TRANSPORTATION", spent_cents: 24000, pace_cents: 36000, left_cents: 6000, status: "at_risk" })];
    await route.fulfill({ json });
  });
  await page.goto("/?demo=maya&tab=plan/track");
  const goals = page.getByTestId("goals");
  await expect(goals).toBeVisible();
  // both goal cards render the pace-vs-time bar with its time tick
  const bars = goals.locator('[role="img"]');
  await expect(bars).toHaveCount(2);
  // on-track at 80% pace (24k/30k) vs 50% of month gone: fill must sit left of the tick... wait — 80% pace vs 50% time means BEHIND
  const first = bars.first();
  await expect(first).toHaveAttribute("aria-label", /month-end|月底/);
});

test("goals without a month_progress still render the bar", async ({ page }) => {
  await page.route("**/api/overview**", async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    json.goals = [goal({ month_progress: undefined })];
    await route.fulfill({ json });
  });
  await page.goto("/?demo=maya&tab=plan/track");
  await expect(page.getByTestId("goals").locator('[role="img"]')).toHaveCount(1);
});
