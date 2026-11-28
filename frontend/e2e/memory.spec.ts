import { expect, test } from "@playwright/test";

// The memory behind "Plainsight remembers you": facts come only from the user, are visible and editable,
// and travel with every question. Runs against the normal demo backend on 8765; whether the model is
// configured or not, "remember that…" is intercepted by rules, so these tests are deterministic.
const BASE = "http://localhost:8765";

test.beforeEach(async ({ page }) => {
  await page.context().clearCookies();
  await page.addInitScript(() => { try { localStorage.clear(); } catch { /* ignore */ } });
});

async function goToAsk(page: import("@playwright/test").Page, path = "/?demo=maya") {
  await page.goto(BASE + path);
  await page.getByRole("button", { name: /^Ask$|^问问$/ }).first().click();
  await expect(page.getByLabel(/^(Your question|你的问题)$/)).toBeVisible({ timeout: 15_000 });
}

test("'remember that' proposes, confirm saves, and the fact rides along on later questions", async ({ page }) => {
  await goToAsk(page);
  // Watching what Ask sends: after saving, the next question must carry the memory.
  const bodies: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/api/ask") && r.method() === "POST") bodies.push(r.postData() || ""); });

  await page.getByLabel("Your question").fill("remember that I'm expecting a baby in March");
  await page.locator("button[type=submit][aria-label=Ask]").click();
  await expect(page.getByText("Remember this?")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Remember", exact: true }).click();
  await expect(page.getByText("Remembered", { exact: true })).toBeVisible();

  // The panel badge shows one fact; the panel lists it.
  await page.getByTitle("Things Plainsight remembers").click();
  await expect(page.getByRole("dialog", { name: "Things Plainsight remembers" }).getByText("I'm expecting a baby in March")).toBeVisible();
  await page.keyboard.press("Escape");

  // A fresh question carries the memory in its request.
  await page.getByLabel("Your question").fill("What bills are due in the next 2 weeks?");
  const sent = page.waitForResponse((r) => r.url().includes("/api/ask") && r.status() === 200, { timeout: 25_000 });
  await page.locator("button[type=submit][aria-label=Ask]").click();
  await sent;  // the second answer arrived
  expect(bodies.some((b) => b.includes("expecting a baby in March"))).toBeTruthy();
});

test("memory panel adds, edits and deletes facts (visitor, on-device)", async ({ page }) => {
  await goToAsk(page);
  await page.getByTitle("Things Plainsight remembers").click();
  // The empty state is honest about what memory is.
  await expect(page.getByText(/Nothing yet/)).toBeVisible();

  await page.getByLabel("Add something to remember").fill("Moving to Austin in June");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("dialog").getByText("Moving to Austin in June")).toBeVisible();

  // Edit it.
  await page.getByRole("button", { name: "Edit" }).first().click();
  await page.locator("input[value='Moving to Austin in June']").fill("Moving to Seattle in June");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog").getByText("Moving to Seattle in June")).toBeVisible();

  // Delete it.
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText(/Nothing yet/)).toBeVisible();
});

test("a duplicate memory is named as already remembered, not saved twice", async ({ page }) => {
  await goToAsk(page);
  await page.getByTitle("Things Plainsight remembers").click();
  await page.getByLabel("Add something to remember").fill("rent is due on the 1st");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.keyboard.press("Escape");

  await page.getByLabel("Your question").fill("remember that rent is due on the 1st");
  await page.locator("button[type=submit][aria-label=Ask]").click();
  await expect(page.getByText(/already in my memory/i)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Remember this?")).toHaveCount(0);
});

test("memory works in Chinese: proposal, save and panel copy are Chinese", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await goToAsk(page);
  await page.getByLabel("你的问题").fill("记住我每个月15号还房贷");   // in Chinese the field is named in Chinese
  await page.locator("button[type=submit][aria-label=Ask]").click();
  await expect(page.getByText("要我记住吗？")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "记住", exact: true }).click();
  await expect(page.getByText("已记住", { exact: true }).first()).toBeVisible();
  await page.getByTitle("Plainsight 记得的事").click();
  await expect(page.getByRole("dialog", { name: "Plainsight 记得的事" }).getByText("我每个月15号还房贷")).toBeVisible();
});

test("remembering a fact is confirmed once, where it happened (no second toast)", async ({ page }) => {
  await goToAsk(page);
  await page.getByLabel("Your question").fill("remember that I'm saving for a car");
  await page.locator("button[type=submit][aria-label=Ask]").click();
  await expect(page.getByText("Remember this?")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Remember", exact: true }).click();
  await expect(page.getByText("Remembered", { exact: true })).toHaveCount(1);
  await page.waitForTimeout(400);                                   // a toast would have appeared by now
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
});
