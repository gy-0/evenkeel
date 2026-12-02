import { test, expect, type Page } from "@playwright/test";

// Continuity: switching a pane moves one underline from the old tab to the new one, and the new panel
// arrives from the chosen tab's side. First and last frames match the resting layout exactly.
const mark = (page: Page) => page.getByTestId("month-panes").getByTestId("sliding-indicator");
const box = async (page: Page, name: RegExp) => {
  const tab = await page.getByRole("tab", { name }).boundingBox();
  const m = await mark(page).boundingBox();
  return { tab: tab!, m: m! };
};

test("the underline is one element that slides, stretches, and lands on the tab", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  const at = await box(page, /^Overview/);
  // at rest it sits exactly under the selected tab
  expect(Math.abs(at.m.x - at.tab.x)).toBeLessThan(1);
  expect(Math.abs(at.m.width - at.tab.width)).toBeLessThan(1);
  expect(Math.abs(at.m.y + at.m.height - (at.tab.y + at.tab.height))).toBeLessThan(1.5);
  await mark(page).evaluate((e) => { (e as HTMLElement).dataset.probe = "same"; });

  await page.getByRole("tab", { name: /^Changes/ }).click();
  // mid-flight: still the same node, between the two tabs
  await page.waitForTimeout(90);
  const mid = await box(page, /^Changes/);
  expect(await mark(page).getAttribute("data-probe")).toBe("same");
  expect(mid.m.x).toBeGreaterThan(at.tab.x + 1);
  expect(mid.m.x).toBeLessThan(mid.tab.x - 1);
  // lands exactly under the new tab
  await expect.poll(async () => { const b = await box(page, /^Changes/); return Math.round(Math.abs(b.m.x - b.tab.x) + Math.abs(b.m.width - b.tab.width)); }).toBe(0);
});

test("the new panel enters from the side of the chosen tab", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  await page.getByRole("tab", { name: /^Changes/ }).click();
  const panel = page.locator("#pane-changes");
  const early = await panel.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41);
  expect(early).toBeGreaterThan(0);            // to the right: Changes sits right of Overview
  await expect.poll(() => panel.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41)).toBe(0);
  await page.getByRole("tab", { name: /^Overview/ }).click();
  const back = await page.locator("#pane-overview").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41);
  expect(back).toBeLessThan(0);                // and back from the left
});

test("rapid clicks are never locked out: the last tab wins, mid-flight", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/months");
  await page.getByRole("tab", { name: /^Leaks/ }).click();
  await page.getByRole("tab", { name: /^Reconcile/ }).click();
  await page.getByRole("tab", { name: /^Changes/ }).click();
  await expect(page.getByRole("tab", { name: /^Changes/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[role=tabpanel]")).toHaveCount(1);
  await expect.poll(async () => { const b = await box(page, /^Changes/); return Math.round(Math.abs(b.m.x - b.tab.x)); }).toBe(0);
});

test("reduced motion: no slide, no shift; the state still changes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?demo=maya&tab=money/months");
  await page.getByRole("tab", { name: /^Changes/ }).click();
  const b = await box(page, /^Changes/);
  expect(Math.abs(b.m.x - b.tab.x)).toBeLessThan(1);
  expect(await page.locator("#pane-changes").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41)).toBe(0);
});

test("Plan panes use the same underline and keyboard still moves between tabs", async ({ page }) => {
  await page.goto("/?demo=maya&tab=plan/whatif");
  await page.getByRole("tab", { name: /^Life sandbox/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /^Debt/ })).toBeFocused();
  await expect(page.getByRole("tab", { name: /^Debt/ })).toHaveAttribute("aria-selected", "true");
  const tab = (await page.getByRole("tab", { name: /^Debt/ }).boundingBox())!;
  await expect.poll(async () => Math.round(Math.abs((await page.getByTestId("plan-panes").getByTestId("sliding-indicator").boundingBox())!.x - tab.x))).toBe(0);
});

// Item 3: segmented controls and the phone tab bar share one pill that leads with its front edge and stretches.
test("the section pill stretches on the way and lands on the new section", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/accounts");
  const nav = page.getByRole("navigation", { name: "Money sections" });
  const pill = nav.getByTestId("sliding-indicator");
  const from = (await pill.boundingBox())!;
  await pill.evaluate((e) => { (e as HTMLElement).dataset.probe = "same"; });
  await nav.getByRole("button", { name: "Months" }).click();
  // sample the flight: somewhere it is longer than either end (front edge ahead, back edge behind)
  let longest = 0, thinnest = Infinity;
  for (let i = 0; i < 12; i++) {
    const b = (await pill.boundingBox())!;
    longest = Math.max(longest, b.width); thinnest = Math.min(thinnest, b.height);
    await page.waitForTimeout(16);
  }
  const target = (await nav.getByRole("button", { name: "Months" }).boundingBox())!;
  expect(longest).toBeGreaterThan(Math.max(from.width, target.width) + 4);
  expect(thinnest).toBeLessThan(from.height - 1);
  expect(await pill.getAttribute("data-probe")).toBe("same");
  await expect.poll(async () => { const b = (await pill.boundingBox())!; return Math.round(Math.abs(b.x - target.x) + Math.abs(b.width - target.width) + Math.abs(b.height - target.height)); }).toBe(0);
});

test("the sub-page under the segmented control enters from the chosen side", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/accounts");
  await page.getByRole("navigation", { name: "Money sections" }).getByRole("button", { name: "Months" }).click();
  const tabs = page.getByTestId("month-panes");
  await expect(tabs).toBeAttached();
  const dx = await tabs.evaluate((e) => { let n: HTMLElement | null = e as HTMLElement, sum = 0; while (n) { sum += new DOMMatrix(getComputedStyle(n).transform).m41; n = n.parentElement; } return sum; });
  expect(dx).toBeGreaterThan(0);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test("the tab bar pill moves between tabs", async ({ page }) => {
    await page.goto("/?demo=maya");
    const bar = page.getByRole("navigation", { name: "Sections", exact: true });
    const pill = bar.getByTestId("sliding-indicator");
    await expect(pill).toHaveCSS("opacity", "1");
    await bar.getByRole("button", { name: "Plan" }).click();
    const icon = (await bar.locator('[data-indicator="plan"]').boundingBox())!;
    await expect.poll(async () => Math.round(Math.abs((await pill.boundingBox())!.x - icon.x))).toBe(0);
  });
});
