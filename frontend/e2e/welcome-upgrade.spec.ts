import { test, expect, type Page } from "@playwright/test";

async function newMember(page: Page) {
  await page.route("**/api/me", route => route.fulfill({ json: { user: { id: "new-member", name: "Ana", plan: "free" }, accounts_enabled: true } }));
  await page.route("**/api/me/overview", route => route.fulfill({ json: { institutions: [] } }));
  await page.route("**/api/plaid/status", route => route.fulfill({ json: { enabled: false, env: "sandbox", sandbox_banks: [] } }));
  await page.goto("/?lang=en");
  await expect(page.getByRole("heading", { name: "Welcome, Ana." })).toBeVisible();
}

test("a member can recover from an empty CSV and open a real snapshot without linking", async ({ page, request }) => {
  await newMember(page);
  await expect(page.getByRole("button", { name: "Link my first bank" })).toBeDisabled();
  const input = page.getByLabel("Choose a CSV file");
  await input.setInputFiles({ name: "empty.csv", mimeType: "text/csv", buffer: Buffer.alloc(0) });
  await expect(page.getByRole("alert")).toHaveText(/file is empty/);
  const csv = await (await request.get("/api/sample.csv")).body();
  await input.setInputFiles({ name: "transactions.csv", mimeType: "text/csv", buffer: csv });
  await expect(page.getByRole("navigation", { name: "Sections" }).first().getByRole("button", { name: /^Today/ })).toBeVisible();
});

test("Chinese mobile onboarding explains sync and privacy using a keyboard disclosure", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await newMember(page);
  await page.getByRole("button", { name: "中文" }).click();
  const summary = page.locator("summary").filter({ hasText: "如何断开连接" });
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/交易明细显示/)).toBeVisible();
  await expect(page.getByRole("link", { name: "查看隐私政策" })).toHaveAttribute("href", "/zh/privacy");
  await expect(page.getByLabel("选择 CSV 文件")).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "先看看演示" }).click();
  await expect(page.getByTestId("home-position")).toBeVisible();
});
