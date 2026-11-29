import { expect, test } from "@playwright/test";

test("file one member row, recover a stale write, and keep month, queue and totals in sync", async ({ page }) => {
  const data = await (await page.request.post("/api/overview", { data: { source: "demo", persona_id: "maya" } })).json();
  const user = { id: "test-member", name: "Household", plan: "free", created_at: 1, plan_until: null };
  await page.route(
    (u) => u.pathname === "/api/me",
    (r) => r.fulfill({ json: { user, accounts_enabled: true } }),
  );
  await page.route("**/api/me/overview", (r) =>
    r.fulfill({
      json: {
        ...data,
        source: { kind: "account" },
        member: { ...user, banks: 2, asks_used: 0, limits: { days: 90, banks: 2, asks: 10 } },
      },
    }),
  );
  const ym = "2026-10",
    ref = "a".repeat(64),
    other = "b".repeat(64);
  let filing: string | null = null,
    conflict = true;
  function book(month: string) {
    return {
      month,
      source: "member",
      available_months: [month, ym],
      coverage: { first_date: ym + "-01", last_date: ym + "-30", stale_banks: [], missing_banks: [], excluded_count: 0 },
      rows: [
        { institution: "North", filing_ref: ref, filing },
        { institution: "South", filing_ref: other, filing: null },
      ].map((r) => ({
        ...r,
        date: month + "-02",
        account: "Checking",
        description: "Deposit",
        amount_cents: 3520,
        currency: "USD",
        bucket: r.filing === "INCOME" ? "income" : "other_in",
      })),
      currencies: [
        {
          currency: "USD",
          income_cents: filing === "INCOME" ? 3520 : 0,
          spend_cents: 0,
          other_in_cents: filing === "INCOME" ? 3520 : 7040,
          unclassified_out_cents: 0,
          transfer_in_cents: 0,
          transfer_out_cents: 0,
          card_payment_in_cents: 0,
          card_payment_out_cents: 0,
          posted_in_cents: 7040,
          posted_out_cents: 0,
          pending_in_cents: 0,
          pending_out_cents: 0,
          posted_count: 2,
          pending_count: 0,
        },
      ],
    };
  }
  await page.route(
    (u) => u.pathname === "/api/me/month-close",
    (r) => r.fulfill({ json: book(new URL(r.request().url()).searchParams.get("month")!) }),
  );
  const calls: unknown[] = [];
  await page.route("**/api/me/month-close/filing", (r) => {
    const p = r.request().postDataJSON();
    calls.push(p);
    if (conflict) {
      conflict = false;
      return r.fulfill({ status: 409, json: { error: { code: "filing_changed" } } });
    }
    filing = p.filing;
    return r.fulfill({ json: book(ym) });
  });
  await page.goto("/?tab=money/months#close");
  const s = page.getByTestId("monthly-close");
  await s.getByLabel("Close month").selectOption(ym);
  await s.getByRole("button", { name: "Review 2 flagged entries" }).click();
  const north = s.getByRole("listitem").filter({ hasText: "North" });
  async function edit(choice: string) {
    await north.getByRole("button", { name: "Edit close filing" }).click();
    await north.getByLabel("File this entry as").selectOption(choice);
    await north.getByRole("button", { name: "Save filing" }).click();
  }
  await edit("INCOME");
  await expect(s.getByRole("alert")).toContainText("entry changed");
  await north.getByRole("button", { name: "Reload entries" }).click();
  await edit("INCOME");
  await expect(s.getByRole("status")).toContainText("Saved");
  await expect(north).toHaveCount(0);
  await expect(s.getByText(/South/)).toBeVisible();
  await s.getByRole("button", { name: "Check totals", exact: true }).click();
  await expect(s.getByRole("row").filter({ hasText: "Income and spending" })).toContainText("$35.20");
  await expect(s.getByLabel("Close month")).toHaveValue(ym);
  await s.getByRole("button", { name: "Review 1 flagged entry" }).click();
  await s.getByLabel("Show entries", { exact: true }).selectOption("filed");
  await expect(north).toContainText("Filed for close: Income");
  await edit("reset");
  await expect(north).toHaveCount(0);
  expect(calls).toEqual([
    { month: ym, ref, previous: null, filing: "INCOME" },
    { month: ym, ref, previous: null, filing: "INCOME" },
    { month: ym, ref, previous: "INCOME", filing: null },
  ]);
});
