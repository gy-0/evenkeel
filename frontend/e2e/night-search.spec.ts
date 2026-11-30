import { expect, test } from "@playwright/test";
import type { Overview } from "../src/api";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

test("review is explicit, scoped to bank and posting version, and lasts only in this demo tab", async ({ page, context }) => {
  let posted = false;
  await context.route("**/api/overview", async route => {
    const response = await route.fetch();
    const d: Overview = await response.json();
    d.institutions = ["North Bank", "West Bank"].map(name => ({ id: name, name, accounts: 1, color: null }));
    d.accounts = d.institutions.map(i => ({ ...d.accounts[0], id: "account" + i.id, institution_id: i.id }));
    d.transactions = d.accounts.map((a, i) => ({ ...d.transactions[0], account_id: a.id, id: "shared", name: "Coffee", display_name: "Coffee", pending: !posted && !i }));
    await route.fulfill({ response, json: d });
  });
  const url = "/?demo=maya&tab=money/transactions";
  await page.goto(url);
  const rows = page.getByRole("button", { name: /^Open transaction details/ });
  const queue = page.getByRole("checkbox", { name: "Only unreviewed" });
  await queue.check();
  await rows.first().click();
  await expect(page.getByText("When this posts, it will need review again.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(2); // Viewing does not mark it.
  await rows.first().click();
  await page.getByRole("button", { name: "Mark reviewed", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mark unreviewed" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("West Bank");
  await page.reload();
  await expect(queue).toBeChecked();
  await expect(rows).toHaveCount(1);
  const other = await context.newPage();
  await other.goto(url);
  await expect(other.getByRole("button", { name: /^Open transaction details/ })).toHaveCount(2);
  await other.close();
  posted = true;
  await page.reload();
  await queue.check();
  await expect(rows).toHaveCount(2);
});
