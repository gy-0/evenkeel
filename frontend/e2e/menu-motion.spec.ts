import { test, expect } from "@playwright/test";

// Pattern f: a select's highlight is one block that glides between options; options arrive 25ms apart.
test("a select's highlight glides from option to option as one block", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/transactions");
  const account = page.getByRole("combobox", { name: "Account" });
  await account.click();
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  const block = list.getByTestId("sliding-indicator");
  await expect(block).toHaveCSS("opacity", "1");
  await block.evaluate((e) => { (e as HTMLElement).dataset.probe = "same"; });
  const focused = page.locator('[role="option"]:focus');
  // at rest it sits on the highlighted option
  const first = (await focused.boundingBox())!;
  await expect.poll(async () => Math.round(Math.abs((await block.boundingBox())!.y - first.y))).toBe(0);
  const firstText = (await focused.textContent()) ?? "";
  await page.keyboard.press("ArrowDown");
  await expect(focused).not.toHaveText(firstText);
  const target = (await focused.boundingBox())!;
  expect(target.y).toBeGreaterThan(first.y);
  // it lands on the newly highlighted option, the same element all along
  await expect.poll(async () => Math.round(Math.abs((await block.boundingBox())!.y - target.y))).toBe(0);
  expect(await block.getAttribute("data-probe")).toBe("same");
  // options do not paint their own highlight on top
  const bg = await focused.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg === "rgba(0, 0, 0, 0)" || bg === "transparent").toBe(true);
});

test("options arrive one after another, 25ms apart", async ({ page }) => {
  await page.goto("/?demo=maya&tab=money/transactions");
  await page.getByRole("combobox", { name: "Account" }).click();
  const delays = await page.getByRole("option").evaluateAll((els) => els.slice(0, 4).map((e) => parseFloat(getComputedStyle(e).animationDelay) * 1000));
  for (let i = 1; i < delays.length; i++) expect(Math.round(delays[i] - delays[i - 1])).toBe(25);
});
