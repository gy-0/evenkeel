import { expect, test } from "@playwright/test";

// The Ask demo on the landing page: it plays on its own, needs no sign-in, and speaks both languages.
// It is scripted copy from the Maya demo ledger, so these checks read the page, never the API.

const QUESTIONS = {
  "/": "Should I spend $200 on dinner this week?",
  "/zh": "这周花 200 美元吃一顿晚饭，合适吗？",
};

for (const [path, question] of Object.entries(QUESTIONS)) {
  test(`the Ask demo plays a full answer on ${path} without a sign-in`, async ({ page }) => {
    await page.goto(path);
    const demo = page.locator("#ask-demo");
    await demo.scrollIntoViewIfNeeded();

    // The question types itself, the steps run, then an answer lands with its numbers.
    await expect(demo).toContainText(question, { timeout: 20_000 });
    await expect(demo).toContainText(/splurge|奢侈/, { timeout: 25_000 });
    await expect(demo).toContainText(/\$36\.55/);

    // Nothing it shows came from the API: the section is a front-end demo.
    expect(await demo.locator("input, textarea").count()).toBe(0);
    await expect(demo.getByText(/Demo · Maya|演示 · Maya/)).toBeVisible();
  });
}

test("the Ask demo moves on to its next question by itself", async ({ page }) => {
  await page.goto("/");
  await page.locator("#ask-demo").scrollIntoViewIfNeeded();
  await expect(page.locator("#ask-demo")).toContainText("Should I spend $200", { timeout: 20_000 });
  // Three turns, each ~15s of typing, thinking and holding: the counter is the cheapest honest signal.
  await expect(page.locator("#ask-demo")).toContainText("I've got my eye on a $1,199 iPhone", { timeout: 40_000 });
});

test("the Ask demo holds its shape on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const demo = page.locator("#ask-demo");
  await demo.scrollIntoViewIfNeeded();
  await expect(demo).toContainText("Should I spend $200", { timeout: 20_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const card = demo.locator("div.relative.flex.h-\\[460px\\]");
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(390);
  expect(box!.height).toBeGreaterThan(400);
});

test("the Ask demo sits on its own lit stage, with a still picture when motion is reduced", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const stage = page.locator("#ask-demo");
  await stage.scrollIntoViewIfNeeded();
  // The navy stage and its CSS light are there whether or not WebGL runs.
  await expect(stage.locator("[data-ask-aurora] .ask-stage-fallback")).toHaveCount(1);
  const bg = await stage.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toBe("rgb(10, 37, 64)");
  await expect(stage.getByRole("heading", { level: 2 })).toContainText("Should I?");
});
