import { expect, test } from "@playwright/test";

test("welcome screen offers the demo households", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Maya", { exact: false }).first()).toBeVisible();
});

test("demo household loads the overview and every tab renders", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?demo=maya");
  await expect(page.getByText("Net worth")).toBeVisible();
  await expect(page.locator(".hero-card .big")).toHaveText(/^\$[\d,]+$/);
  for (const tab of ["Accounts", "Activity", "Bills", "Paycheck", "Privacy", "Home"]) {
    await page.locator(".toptab", { hasText: tab }).click();
    await expect(page.locator(".toptab.on")).toHaveText(tab);
  }
  expect(errors).toEqual([]);
});

test("Ask answers with the engine's numbers and shows its working", async ({ page }) => {
  await page.goto("/?demo=maya");
  const ask = page.locator(".ask");
  await ask.getByRole("button", { name: "What am I paying for subscriptions?" }).click();
  await expect(ask.locator(".ask-head")).toHaveText(/^\$[\d,.]+\/mo$/);
  await expect(ask.locator(".ask-answer p").first()).toContainText("subscriptions costing");

  await ask.getByLabel("Your question").fill("Can I afford $1,000,000?");
  await ask.getByRole("button", { name: "Ask" }).click();
  await expect(ask.locator(".ask-head")).toHaveText("Not right now");
  await ask.getByText("How this was worked out").click();
  await expect(ask.getByText("no AI was used")).toBeVisible();
});

test("Ask points to examples when it can't help", async ({ page }) => {
  await page.goto("/?demo=diego");
  const ask = page.locator(".ask");
  await ask.getByLabel("Your question").fill("what's the weather tomorrow");
  await ask.getByLabel("Your question").press("Enter");
  await expect(ask.locator(".chip").first()).toBeVisible();
  await expect(ask.locator(".ask-answer p")).toContainText("I can answer questions");
});

test("CSV import works end to end", async ({ page, request }) => {
  const csv = await (await request.get("/api/sample.csv")).text();
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "bank.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("Net worth")).toBeVisible();
});
