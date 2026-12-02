import { expect, test, type Page } from "@playwright/test";

// With the app set to 中文, the pages below must read in Chinese all the way down. Merchant, account and bank names stay
// as they are, so any run of three or more English words is a failure unless every word comes from those names.

const PAGES: [string, string][] = [
  ["review", "月度简报"],
  ["accounts", "账户"],
  ["activity", "交易明细"],
  ["recurring", "账单与订阅"],
  ["privacy", "隐私与数据"],
  ["settings", "设置"],
];
// Product and provider names that are proper nouns in either language.
const PROPER = ["plainsight", "plaid", "vercel", "postgres", "ask", "plus", "csv", "apr", "apy", "iphone"];

let vocab: Set<string>;

test.beforeAll(async ({ request }) => {
  const r = await request.post("/api/overview", { data: { source: "demo", persona_id: "maya", hidden: [] } });
  expect(r.ok()).toBeTruthy();
  const o = await r.json();
  const names: string[] = [
    ...o.accounts.map((a: { name: string }) => a.name),
    ...o.institutions.map((i: { name: string }) => i.name),
    ...o.transactions.flatMap((t: { name: string; merchant: string | null; account_name: string }) => [t.name, t.merchant ?? "", t.account_name]),
    ...o.recurring.map((r: { merchant: string }) => r.merchant),
  ];
  vocab = new Set([...PROPER, ...names.flatMap((n) => n.toLowerCase().split(/[^a-z0-9'’&+.-]+/))].filter(Boolean));
});

async function englishRuns(page: Page, scope: string): Promise<string[]> {
  const texts = await page.evaluate((sel) => {
    const out: string[] = [];
    for (const root of Array.from(document.querySelectorAll(sel))) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        const t = n.textContent?.trim();
        if (!el || !t || el.closest("script,style,svg")) continue;
        if (typeof el.checkVisibility === "function" && !el.checkVisibility()) continue;
        out.push(t);
      }
      root.querySelectorAll<HTMLInputElement>("input[placeholder]").forEach((i) => out.push(i.placeholder));
    }
    return out;
  }, scope);
  const bad: string[] = [];
  for (const t of texts) {
    for (const m of t.matchAll(/[A-Za-z][A-Za-z'’&.+-]*(?:[\s,:·]+[A-Za-z][A-Za-z'’&.+-]*){2,}/g)) {
      const words = m[0].toLowerCase().split(/[^a-z0-9'’&+.-]+/).filter(Boolean);
      if (words.some((w) => !vocab.has(w) && !vocab.has(w.replace(/[.'’]+$/, "")))) bad.push(`${m[0]}  ⟵  "${t}"`);
    }
  }
  return bad;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plainsight.lang", "zh"));
});

for (const [tab, heading] of PAGES) {
  test(`the ${tab} page reads in Chinese`, async ({ page }) => {
    await page.goto(`/?demo=maya&tab=${tab}`);
    await expect(page.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible();
    await page.waitForTimeout(300);
    expect(await englishRuns(page, "main")).toEqual([]);
  });
}

test("the ⌘K palette reads in Chinese", async ({ page }) => {
  await page.goto("/?demo=maya&tab=review");
  await expect(page.getByRole("heading", { level: 1, name: "月度简报" })).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByPlaceholder("提个问题、找账户或搜索交易…")).toBeVisible();
  expect(await englishRuns(page, "[role=dialog]")).toEqual([]);
  await dialog.getByPlaceholder("提个问题、找账户或搜索交易…").fill("Netflix");
  await expect(dialog.getByText("Ask Plainsight：")).toBeVisible();
  expect(await englishRuns(page, "[role=dialog]")).toEqual([]);
});

test("recurring and transaction sheets read in Chinese", async ({ page }) => {
  await page.goto("/?demo=maya&tab=recurring");
  await page.getByRole("tab", { name: /订阅/ }).click();
  await page.getByRole("button", { name: /打开 Netflix 的详情/ }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("为什么算作固定扣款");
  await expect(sheet.getByRole("link", { name: /取消或更改套餐/ })).toBeVisible();
  expect(await englishRuns(page, "[role=dialog]")).toEqual([]);

  await page.goto("/?demo=maya&tab=activity");
  await page.getByRole("button", { name: /打开 Trader Joe's 的交易详情/ }).first().click();
  await expect(page.getByRole("dialog")).toContainText("可以做什么");
  expect(await englishRuns(page, "[role=dialog]")).toEqual([]);
});

test("the monthly brief headline and leaks come from the Chinese twins", async ({ page }) => {
  await page.goto("/?demo=maya&tab=review");
  await expect(page.getByText("每一块钱都去了哪")).toBeVisible();
  await page.getByRole("tab", { name: /^漏洞/ }).click();
  await expect(page.getByText("这些钱正在悄悄流走")).toBeVisible();
  await expect(page.getByRole("button", { name: /Netflix 涨价了/ })).toBeVisible();
});
