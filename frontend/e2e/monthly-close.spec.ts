import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";

const link = "/?demo=maya&tab=money/months#close";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/logo/*", (route) => route.fulfill({ status: 404 }));
});
const sheet = {
  posted_count: 3,
  pending_count: 1,
  posted_in_cents: 12345,
  posted_out_cents: 998,
  income_cents: 12345,
  spend_cents: 998,
  other_in_cents: 0,
  unclassified_out_cents: 0,
  transfer_in_cents: 0,
  transfer_out_cents: 0,
  card_payment_in_cents: 0,
  card_payment_out_cents: 0,
  pending_in_cents: 0,
  pending_out_cents: 350,
};
function book(month: string, source = "demo") {
  return {
    source,
    month,
    available_months: [month, "2025-09"],
    coverage: {
      first_date: "2025-09-01",
      last_date: month + "-03",
      truncated: true,
      syncing: false,
      possible_overlap_banks: ["Granite Bank"],
      stale_banks: ["River Bank"],
      missing_banks: [],
      excluded_count: 0,
    },
    currencies: [
      { ...sheet, currency: "CAD" },
      { ...sheet, currency: "USD" },
    ],
    rows: [
      {
        date: month + "-03",
        institution: "River Bank",
        account: "Checking",
        description: "Metro ticket",
        currency: "USD",
        amount_cents: -350,
        bucket: "pending",
      },
    ],
  };
}

test("month selector, per-currency worksheet, exception queue and sample download", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/api/month-close", (r) => {
    const body = r.request().postDataJSON();
    expect(body).toEqual({ month: expect.stringMatching(/^\d{4}-\d{2}$/), persona_id: "maya" });
    return r.fulfill({ json: book(body.month) });
  });
  await page.route("**/api/month-close/export", (r) => {
    expect(r.request().postDataJSON()).toEqual({ month: "2025-09", persona_id: "maya" });
    return r.fulfill({ contentType: "application/zip", body: Buffer.from("PK\x05\x06" + "\0".repeat(18)) });
  });
  await page.goto(link);
  const studio = page.getByTestId("monthly-close");
  await studio.getByLabel("Close month").selectOption("2025-09");
  await expect(studio.getByRole("table")).toHaveCount(2);
  await expect(studio.getByRole("table").first()).toContainText("C$123.45");
  await expect(studio.getByText("Not refreshed: River Bank")).toBeVisible();
  await expect(studio.getByText(/Check the logins for Granite Bank/)).toBeVisible();
  expect(await studio.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await studio.getByRole("button", { name: /Review 1 flagged/ }).click();
  await expect(studio.getByText("Metro ticket")).toBeVisible();
  await expect(studio.getByText("−$3.50")).toBeVisible();
  await studio.getByRole("button", { name: "View export options" }).click();
  const wait = page.waitForEvent("download");
  await studio.getByRole("button", { name: "Download sample ZIP" }).click();
  expect((await wait).suggestedFilename()).toBe("sample-month-close-2025-09.zip");
});

test("real sample ZIP contains the account worksheet, ledger, summary and readme", async ({ page }) => {
  await page.goto(link);
  const studio = page.getByTestId("monthly-close");
  await expect(studio.getByRole("table").first()).toBeVisible();
  await studio.getByRole("button", { name: "Export", exact: true }).click();
  const wait = page.waitForEvent("download");
  await studio.getByRole("button", { name: "Download sample ZIP" }).click();
  const bytes = await readFile((await (await wait).path())!);
  expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
  for (const filename of ["summary.html", "account-activity.csv", "statement-summary.csv", "ledger.csv", "README.txt"])
    expect(bytes.includes(filename)).toBe(true);
});

async function member(page: Page, plan: string) {
  const overview = await (await page.request.post("/api/overview", { data: { source: "demo", persona_id: "maya" } })).json();
  const user = { id: "m", name: "Test", plan, plan_until: null, created_at: 1 };
  await page.route(
    (u) => u.pathname === "/api/me",
    (r) => r.fulfill({ json: { user, accounts_enabled: true } }),
  );
  await page.route("**/api/me/overview", (r) =>
    r.fulfill({
      json: {
        ...overview,
        source: { kind: "account" },
        member: { ...user, banks: 1, asks_used: 0, limits: { days: 90, banks: 2, asks: 10 } },
      },
    }),
  );
  await page.route(
    (u) => u.pathname === "/api/me/month-close",
    (r) => {
      expect(r.request().method()).toBe("GET");
      return r.fulfill({ json: book(new URL(r.request().url()).searchParams.get("month")!, "member") });
    },
  );
}
for (const plan of ["free", "plus"])
  test(plan + " member inspects ledger and receives correct export option", async ({ page }) => {
    await member(page, plan);
    const leaked: string[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname.startsWith("/api/month-close")) leaked.push(r.url());
    });
    await page.goto("/?tab=money/months#close");
    const studio = page.getByTestId("monthly-close");
    await expect(studio.getByRole("table")).toHaveCount(2);
    await studio.getByRole("button", { name: "Export", exact: true }).click();
    if (plan === "free") {
      await expect(studio.getByRole("button", { name: "Download close ZIP" })).toHaveCount(0);
      await expect(studio.getByText("Plus isn’t on sale yet.")).toBeVisible();
      await expect(studio.getByRole("link", { name: "Open transactions for a free CSV" })).toBeVisible();
    } else {
      await page.route(
        (u) => u.pathname === "/api/me/month-close/export",
        (r) => {
          expect(r.request().method()).toBe("GET");
          return r.fulfill({ status: 402, json: { error: { code: "plan_limit" } } });
        },
      );
      await studio.getByRole("button", { name: "Download close ZIP" }).click();
      // The member endpoint still reports Plus. Never sell the same member another plan after a conflicting export response.
      await expect(studio.getByRole("link", { name: "Review your existing subscription in Settings" })).toBeVisible();
      await expect(studio.getByRole("button", { name: "Register interest in Plus" })).toHaveCount(0);
    }
    expect(leaked).toEqual([]);
  });

test("CSV source in Chinese never requests a demo or member close", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("month-close")) calls.push(r.url());
  });
  await page.route("**/api/overview", async (r) => {
    const resp = await r.fetch();
    const data = await resp.json();
    await r.fulfill({ json: { ...data, source: { kind: "csv" } } });
  });
  await page.goto("/?demo=maya&tab=money/months&lang=zh#close");
  const studio = page.getByTestId("monthly-close");
  await expect(studio.getByText("核对导入的流水")).toBeVisible();
  await expect(studio).toContainText("导出 CSV");
  await expect(studio.getByText("模拟流水")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("an empty exception queue opens on the whole month's ledger, not a blank page", async ({ page }) => {
  await page.route("**/api/month-close", (r) => {
    const body = r.request().postDataJSON();
    // a quiet month: no pending, unclassified or money-in rows at all — nothing to review. Money in
    // cannot join this fixture because unconfirmed income is itself a queue entry: the member is the
    // only one who knows whether a deposit was earned, so the queue is empty only when nothing came in.
    return r.fulfill({ json: { ...book(body.month), rows: [
      { date: body.month + "-03", institution: "River Bank", account: "Checking", description: "Groceries",
        currency: "USD", amount_cents: -4200, bucket: "spend" },
    ] } });
  });
  await page.goto(link);
  await page.getByRole("button", { name: /Review entries|复核明细/ }).click();
  // the default filter reads as the whole ledger, and rows are visible without touching anything
  await expect(page.getByLabel(/Show entries|筛选流水/)).toHaveValue("");
  await expect(page.getByText("Groceries").first()).toBeVisible();
  // and the guidance link jumps straight to the export step
  await page.getByRole("button", { name: /Go straight to export|直接前往导出归档/ }).click();
  await expect(page.getByRole("button", { name: /Export|导出归档/ }).first()).toHaveAttribute("aria-current", "step");
});

test("unconfirmed income sits in the review queue alongside the exceptions", async ({ page }) => {
  // Confirming income is the point of the close's review step: the system files every deposit, but
  // only the member knows which ones were earned. An income row nobody filed must appear in the
  // default queue; once it is filed it leaves the queue, and the export then counts it as confirmed.
  await page.route("**/api/month-close", (r) => {
    const body = r.request().postDataJSON();
    return r.fulfill({ json: { ...book(body.month), rows: [
      { date: body.month + "-10", institution: "River Bank", account: "Checking", description: "Payroll",
        currency: "USD", amount_cents: 240000, bucket: "income" },
      { date: body.month + "-03", institution: "River Bank", account: "Checking", description: "Groceries",
        currency: "USD", amount_cents: -4200, bucket: "spend" },
    ] } });
  });
  await page.goto(link);
  await page.getByRole("button", { name: /Review entries|复核明细/ }).click();
  // the queue (not just a filter away) shows the income row and its system-filed label
  await expect(page.getByText("Payroll").first()).toBeVisible();
  // and groceries — plain spending with nothing to check — stays out of the queue
  await expect(page.getByText("Groceries").first()).toHaveCount(0);
});
