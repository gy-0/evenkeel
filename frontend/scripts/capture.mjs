import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";

// Visual inspection helper, not a test: captures the screens we iterate on at the sizes in the product bar.
// Usage from frontend/: node scripts/capture.mjs ../docs/screenshots/overnight/baseline
const out = path.resolve(process.argv[2] ?? "../docs/screenshots/overnight/latest");
const base = process.env.PLAINSIGHT_WEB ?? "http://localhost:5173";
const routes = process.argv.slice(3);
const todo = routes.length ? routes : ["/", "/zh", "/?demo=maya", "/?demo=maya&tab=accounts", "/?demo=maya&tab=activity", "/?demo=maya&tab=recurring"];
const sizes = [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
  ["tablet", { width: 768, height: 1024 }],
];

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
for (const [sizeName, viewport] of sizes) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, isMobile: sizeName === "phone", hasTouch: sizeName === "phone" });
  page.on("console", (m) => { if (m.type() === "error") console.error(`console:${sizeName}`, m.text()); });
  for (const route of todo) {
    const name = (route === "/" ? "landing" : route.replace(/^\//, "").replace(/[?&=]+/g, "-").replace(/[^a-z0-9_-]+/gi, "-") || "landing");
    await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    await page.waitForTimeout(1400);
    await page.screenshot({ path: path.join(out, `${name}-${sizeName}.png`), fullPage: false });
    if (sizeName === "desktop") await page.screenshot({ path: path.join(out, `${name}-${sizeName}-full.png`), fullPage: true });
  }
  await page.close();
}
await browser.close();
console.log(out);
