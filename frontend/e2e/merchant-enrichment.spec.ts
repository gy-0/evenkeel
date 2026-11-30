import { expect, test } from "@playwright/test";

test.afterEach(async ({ page }) => {
  // Drain in-flight route handlers before teardown: context.close() disposes route.fetch()
  // response bodies first, and a handler still reading response.json() would then crash with
  // "Response has been disposed". See close-revisit.spec.ts for the full anatomy of that race.
  await page.unrouteAll({ behavior: "wait" });
});

// A 1x1 valid PNG so the enriched logo loads cleanly without touching the network.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

test("a CSV row shows its enriched display name and logo, while keeping the raw statement line", async ({ page }) => {
  await page.route("**/api/logo/philzcoffee.com", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: TINY_PNG }),
  );
  await page.route("**/api/overview", async (route) => {
    const res = await route.fetch();
    const o = await res.json();
    const row = o.transactions.find((t: { name: string }) => t.name.includes("PHILZ COFFEE"));
    if (row) {
      row.display_name = "Philz Coffee";
      row.domain = "philzcoffee.com";
      row.logo = "/api/logo/philzcoffee.com";
      o.merchant_sites = {
        ...(o.merchant_sites ?? {}),
        [row.name]: { domain: "philzcoffee.com", website: "https://philzcoffee.com" },
      };
    }
    await route.fulfill({ response: res, json: o });
  });

  const csv = [
    "Date,Description,Amount,Balance",
    "2026-11-18,PAYROLL DIRECT DEP,3200.00,5200.00",
    "2026-11-20,SQ *PHILZ COFFEE #0412 CA,-7.25,5192.75",
  ].join("\n");

  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "bank.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(page.getByRole("navigation", { name: "Sections" }).first().getByRole("button", { name: /^Money/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Sections" }).first().getByRole("button", { name: /^Money/ }).click();
  await page.getByRole("navigation", { name: "Money sections" }).getByRole("button", { name: "Transactions" }).click();

  const rowBtn = page.getByRole("button", { name: "Open transaction details for Philz Coffee" });
  await expect(rowBtn).toBeVisible();
  await expect(rowBtn.locator('img[src="/api/logo/philzcoffee.com"]')).toBeVisible();

  await rowBtn.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "Philz Coffee" })).toBeVisible();
  await expect(sheet.getByText("On your statement: SQ *PHILZ COFFEE #0412 CA")).toBeVisible();
  await expect(sheet.getByRole("link", { name: "philzcoffee.com" })).toBeVisible();
});

test("the privacy page explains AI lookup for unrecognised merchant names in EN and ZH", async ({ page }) => {
  await page.goto("/?demo=maya&tab=privacy");
  await expect(page.getByText(/Unrecognised merchant descriptions on spending rows are also looked up by the AI/)).toBeVisible();

  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
  await page.goto("/?demo=maya&tab=privacy");
  await expect(page.getByText(/遇到无法识别的消费商家时，AI 也会按账单上的商家描述识别名称和网站图标/)).toBeVisible();
});
