/**
 * Build the self-contained motion lab.
 *
 *   node src/components/scene/build-demo.mjs
 *
 * esbuild bundles demo.ts + engine.ts into one IIFE; the template, CSS and bundle
 * are inlined into frontend/public/motion-lab.html. The result opens from the file
 * system with no server and makes no network requests.
 */
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, "../../..");

const result = await build({
  entryPoints: [path.join(dir, "demo.js")],
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  charset: "utf8",
  legalComments: "none",
  write: false,
});

const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = await readFile(path.join(dir, "demo.css"), "utf8");
const template = await readFile(path.join(dir, "demo.html"), "utf8");
const html = template.replace("/*__CSS__*/", () => css).replace("/*__JS__*/", () => js);
const out = path.join(root, "public/motion-lab.html");

await writeFile(out, html);
const kb = (Buffer.byteLength(html) / 1024).toFixed(1);
console.log(`wrote ${path.relative(process.cwd(), out)} (${kb} KB, self-contained)`);
