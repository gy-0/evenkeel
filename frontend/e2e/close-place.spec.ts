import { expect, test } from "@playwright/test";

for (const lang of ["en", "zh"]) test("keep close month and step across Money navigation: " + lang, async ({page}) => {
  const zh = lang === "zh";
  await page.goto("/?demo=maya&tab=money/months&lang=" + lang + "#close");
  const studio = page.getByTestId("monthly-close"), selector = studio.getByLabel(zh ? "对账月份" : "Close month");
  await expect(studio.getByRole("table").first()).toBeVisible();
  const months = await selector.locator("option").evaluateAll(opts => opts.map(o => ({ value:(o as HTMLOptionElement).value, text:o.textContent! })));
  expect(months.length).toBeGreaterThan(1);
  const first = await selector.inputValue(), previous = months.find(m => m.value !== first)!;
  await selector.selectOption(previous.value);
  const exp = studio.getByRole("button", {name:zh ? "导出归档" : "Export", exact:true});
  await exp.click();
  const tabs = page.getByRole("navigation", {name:zh ? "钱的分类" : "Money sections"});
  await tabs.getByRole("button",{name:zh ? "交易明细" : "Transactions",exact:true}).click();
  await expect(studio).toHaveCount(0);
  await tabs.getByRole("button",{name:zh ? "按月回顾" : "Months",exact:true}).click();
  await expect(exp).toHaveAttribute("aria-current","step");
  await expect(selector).toHaveValue(previous.value);
  await expect(studio.getByText(previous.text+" · ZIP",{exact:true})).toBeVisible();
  await selector.selectOption(first);
  const totals = studio.getByRole("button",{name:zh ? "核对收支" : "Check totals",exact:true});
  await expect(totals).toHaveAttribute("aria-current","step");
  await selector.selectOption(previous.value); await exp.click();
  // A new document must not recover any private workspace position from storage or URL.
  expect(new URL(page.url()).searchParams.has("month")).toBe(false);
  await page.reload();
  await expect(selector).toHaveValue(first); await expect(totals).toHaveAttribute("aria-current","step");
});

test("switching away from a household clears its old bookmark even when reopening the same demo", async ({page})=>{
  await page.goto("/?demo=maya&tab=money/months#close");
  const studio = page.getByTestId("monthly-close"), selector = studio.getByLabel("Close month");
  await expect(studio.getByRole("table").first()).toBeVisible();
  const first = await selector.inputValue(); await selector.selectOption({index:1});
  await studio.getByRole("button",{name:"Export",exact:true}).click();
  await page.getByRole("button",{name:"Switch",exact:true}).click();
  await page.getByRole("button",{name:"Maya",exact:true}).click();
  await expect(page.getByRole("dialog")).toBeVisible();await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Money",exact:true}).first().click();
  await page.getByRole("navigation",{name:"Money sections"}).getByRole("button",{name:"Months",exact:true}).click();
  // a fresh household opens the brief on its overview; the worksheet is one tab away
  await page.getByRole("tab",{name:"Reconcile"}).click();
  await expect(selector).toHaveValue(first);await expect(studio.getByRole("button",{name:"Check totals",exact:true})).toHaveAttribute("aria-current","step");
});
