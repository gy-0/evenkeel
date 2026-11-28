import { test } from "@playwright/test";

/** Every test in the file starts as a first-time visitor: no cookies, nothing remembered on the device. */
export function freshVisitor() {
  test.beforeEach(async ({ page }) => {
    await page.context().clearCookies();
    await page.addInitScript(() => { try { localStorage.clear(); } catch { /* ignore */ } });
  });
}
