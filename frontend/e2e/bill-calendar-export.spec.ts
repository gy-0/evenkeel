import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("bill dates download as private all-day events without financial details", async ({ page }) => {
  await page.goto("/?demo=maya&tab=recurring");
  const calendar = page.getByLabel("Next 30 days bill calendar");
  await expect(calendar).toBeVisible();
  const expected = await calendar.locator("button[title]:enabled").count();
  const pending = page.waitForEvent("download");
  await calendar.getByRole("button", { name: "Export bill dates" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("expected-bill-dates.ics");
  const text = await readFile((await download.path())!, "utf8");
  const dates = text.match(/DTSTART;VALUE=DATE:\d{8}/g) ?? [];
  expect(dates.length).toBeGreaterThan(0);
  expect(new Set(dates).size).toBe(expected);
  expect(dates.length).toBe(expected);
  expect(text).toContain("CLASS:PRIVATE\r\nTRANSP:TRANSPARENT");
  expect(text).not.toMatch(/Netflix|Spotify|\$|RRULE/i);
});
