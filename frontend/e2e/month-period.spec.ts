import { test, expect } from "@playwright/test";

test('month changes in either view keep the worksheet and spending trends on the same period',async({page})=>{
  await page.goto('/?demo=maya&tab=money/months#close');
  const studio = page.getByTestId('monthly-close');
  const sel = studio.getByLabel('Close month');
  const chips = page.getByRole('group',{name:'Select month'}).getByRole('button');
  await expect(sel).toBeVisible();
  await expect(chips.nth(2)).toBeVisible();
  await expect.poll(()=>sel.locator('option').count()).toBeGreaterThan(2);
  // The default month depends on the calendar (early in a month it is the month just closed), so move to a fixed one.
  const latest = await sel.locator('option').nth(0).getAttribute('value');
  const prev = await sel.locator('option').nth(2).getAttribute('value');
  await sel.selectOption(prev!);
  await expect(chips.nth(2)).toHaveAttribute('aria-pressed','true');
  await studio.getByRole('button',{name:'Export',exact:true}).click();
  await chips.first().click();
  await expect(sel).toHaveValue(latest!);
  await expect(studio.getByRole('button',{name:'Check totals',exact:true})).toHaveAttribute('aria-current','step');
});
