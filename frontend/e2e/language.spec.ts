import { expect, test } from "@playwright/test";
import { freshVisitor } from "./fresh";

// One rule for the language everywhere (owner, 2026-11-28): ?lang=, then /zh, then the saved choice, then the
// browser's own language. A Chinese browser opening a demo link gets the app in Chinese.
freshVisitor();

test.describe("a Chinese browser", () => {
  test.use({ locale: "zh-CN" });
  test("opens a demo link in Chinese", async ({ page }) => {
    await page.goto("/?demo=maya");
    await expect(page.getByRole("button", { name: /^今天$/ }).first()).toBeVisible({ timeout: 15_000 });
  });
  test("still gets English when the link says so", async ({ page }) => {
    await page.goto("/?demo=maya&lang=en");
    await expect(page.getByRole("button", { name: /^Today$/ }).first()).toBeVisible({ timeout: 15_000 });
  });
});

test("an English browser gets English, and ?lang=zh switches the app too", async ({ page }) => {
  await page.goto("/?demo=maya");
  await expect(page.getByRole("button", { name: /^Today$/ }).first()).toBeVisible({ timeout: 15_000 });
  await page.goto("/?demo=maya&lang=zh");
  await expect(page.getByRole("button", { name: /^今天$/ }).first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /^钱$|^资金$|^Money$/ }).first().click().catch(() => {});
  await expect(page.getByRole("button", { name: /^今天$/ }).first()).toBeVisible();   // still Chinese after the address bar is tidied
  expect(await page.evaluate(() => localStorage.getItem("plainsight.lang"))).toBe("zh");
});
