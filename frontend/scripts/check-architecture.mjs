#!/usr/bin/env node
// Architecture rules the build enforces. Each rule names the decision it protects (docs/architecture/decisions.md).
// Run: node scripts/check-architecture.mjs (part of `npm run build`).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SRC = new URL("../src", import.meta.url).pathname;
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.(tsx?|css)$/.test(f) && files.push(p); } })(SRC);

const problems = [];
const rule = (id, why, test) => { for (const f of files) { const rel = relative(SRC, f); for (const msg of test(rel, readFileSync(f, "utf8"))) problems.push(`${rel}: ${msg}\n    rule ${id}: ${why}`); } };

// ADR-001: one implementation per concept; no parallel "new/old" variants side by side.
rule("ADR-001", "one implementation per concept; replace the old one instead of adding a variant",
  (rel) => /(Next|Classic|Old|Legacy|V\d)\.(tsx?)$/.test(rel) ? [`file name marks a parallel implementation`] : []);
rule("ADR-001", "one implementation per concept; replace the old one instead of adding a variant",
  (rel, src) => [...src.matchAll(/\b(?:function|const)\s+([A-Z]\w*(?:Classic|Legacy|Old))\b/g)].map((m) => `component ${m[1]} is a parallel implementation`));
// ADR-001: the design is not switchable; no design flag may come back.
rule("ADR-001", "one design for everyone; no design flags",
  (rel, src) => /\buseNext\b|\?design=|plainsight\.design\b/.test(src) && !rel.endsWith(".css") ? ["design flag"] : []);

// ADR-013: format.ts turns cents into text; the currency-symbol rule and the minus sign live there.
rule("ADR-013", "format money with money() / compact() / symbol() from format.ts",
  (rel, src) => rel === "format.ts" || rel.endsWith(".css") ? [] : [
    ...(/["'`]C\$/.test(src) ? ["writes the C$ symbol by hand"] : []),
    ...(/style:\s*["']currency["']/.test(src) ? ["formats currency with Intl instead of money()"] : []),
  ]);

if (problems.length) { console.error(`Architecture check failed (${problems.length}):\n` + problems.join("\n")); process.exit(1); }
console.log(`Architecture check passed (${files.length} files).`);
