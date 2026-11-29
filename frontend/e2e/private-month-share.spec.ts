import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const publicLink = "https://plainsight.gaoyuan.work/";
const publicLines = ["Plainsight", "Try a monthly brief", "Explore a ledger across banks with demo data.", "No bank connection needed.", publicLink];

async function openShare(page: Page, persona: string) {
  await page.goto(`/?demo=${persona}&tab=review#private-context`);
  await page.getByRole("button", { name: "Share card" }).click();
  return page.getByRole("dialog");
}

// Record text *actually drawn* on the exported surface. An aria label or hidden DOM can diverge from a PNG.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.closest('[role="dialog"]')) {
        const lines = this.canvas.dataset.drawn ? JSON.parse(this.canvas.dataset.drawn) : [];
        this.canvas.dataset.drawn = JSON.stringify([...lines, text]);
      }
      return fill.call(this, text, ...args);
    };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (value: string) => { document.body.dataset.clip = value; },
    } });
  });
});

test("public PNG and link contain no household data across sources", async ({ page }) => {
  let first = "";
  for (const persona of ["maya", "diego"]) {
    const dialog = await openShare(page, persona);
    const canvas = dialog.locator("canvas");
    expect([...new Set(JSON.parse(await canvas.getAttribute("data-drawn") ?? "[]"))]).toEqual(publicLines);
    expect(await page.locator("body").getAttribute("data-clip")).toBeNull();
    const image = await canvas.evaluate(c => (c as HTMLCanvasElement).toDataURL());
    if (first) expect(image === first).toBe(true); else first = image;
    await dialog.getByRole("button", { name: "Copy public link" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-clip", publicLink);
    await expect(dialog.getByRole("status")).toHaveText("Public invitation link copied.");
  }
});

test("personal image requires fresh consent and download equals visible preview", async ({ page }) => {
  const dialog = await openShare(page, "maya");
  const canvas = dialog.locator("canvas");
  const box = dialog.getByRole("checkbox", { name: "Include monthly totals in the image" });
  await box.check();
  const label = await canvas.getAttribute("aria-label");
  expect(label).toMatch(/Income: .*Spending: .*Net: /);
  const lines: string[] = JSON.parse(await canvas.getAttribute("data-drawn") ?? "[]");
  expect(lines.slice(-6).join(" · ")).toBe(label);
  const png = await canvas.evaluate(c => (c as HTMLCanvasElement).toDataURL().split(",")[1]);
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download image" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^plainsight-brief-\d{4}-\d{2}\.png$/);
  expect((await readFile((await download.path())!)).toString("base64") === png).toBe(true);
  await dialog.getByRole("button", { name: "Copy public link" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-clip", publicLink);
  await page.keyboard.press("Escape");
  const trigger = page.getByRole("button", { name: "Share card" });
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(box).not.toBeChecked();
  expect([...new Set(JSON.parse(await canvas.getAttribute("data-drawn") ?? "[]"))]).toEqual(publicLines);
});

test("changing the selected brief invalidates consent while the dialog is open", async ({ page }) => {
  const dialog = await openShare(page, "maya");
  const box = dialog.getByRole("checkbox");
  await box.check();
  // Simulate the parent replacing the selected brief during a refresh (background controls are normally inert).
  await page.locator('[aria-label="Select month"] button[aria-pressed="false"]').first().evaluate(el => (el as HTMLButtonElement).click());
  await expect(box).not.toBeChecked();
  await expect(dialog.getByRole("img")).toHaveAccessibleName(publicLines.join(" · "));
});

test("Chinese mobile invitation has no dates or totals and keeps both actions reachable", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto("/?demo=maya&tab=review&lang=zh");
  await page.getByRole("button", { name: "生成分享卡" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox", { name: "在图片中加入所选月份的收支" })).not.toBeChecked();
  const lines = ["Plainsight", "来看看月度简报", "用演示账户体验跨行流水。", "无需连接自己的银行。", publicLink];
  await expect(dialog.getByRole("img")).toHaveAccessibleName(lines.join(" · "));
  expect([...new Set(JSON.parse(await dialog.locator('canvas').getAttribute('data-drawn') ?? '[]'))]).toEqual(lines);
  await expect(dialog.getByRole("button", { name: "复制公开邀请链接" })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "下载图片" })).toBeInViewport();
});
