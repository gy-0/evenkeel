#!/usr/bin/env node
// Architecture rules the build enforces. Each rule names the decision it protects (docs/architecture/decisions.md).
// Run: node scripts/check-architecture.mjs (part of `npm run build`).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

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
  (rel, src) => /\buseNext\b|\?design=|plainsight\.design\b|design-next|data-design=/.test(src) ? ["design flag"] : []);
if (/design-next/.test(readFileSync(new URL("../index.html", import.meta.url), "utf8")))
  problems.push("index.html: design flag\n    rule ADR-001: one design for everyone; no design flags");

// ADR-013: format.ts turns cents into text; the currency-symbol rule and the minus sign live there.
rule("ADR-013", "format money with money() / compact() / symbol() from format.ts",
  (rel, src) => rel === "format.ts" || rel.endsWith(".css") ? [] : [
    ...(/["'`]C\$/.test(src) ? ["writes the C$ symbol by hand"] : []),
    ...(/style:\s*["']currency["']/.test(src) ? ["formats currency with Intl instead of money()"] : []),
  ]);

// ADR-014: deletion over accumulation; every source file is reached by imports from main.tsx, so dead files can't pile up.
{
  const resolve = (from, spec) => {
    const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? join(from, "..", spec) : null;
    if (!base) return null;
    return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((c) => files.includes(c)) ?? null;
  };
  const seen = new Set(), todo = [join(SRC, "main.tsx")];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of readFileSync(f, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const r = resolve(f, m[1]);
      if (r) todo.push(r);
    }
  }
  for (const f of files) if (/\.tsx?$/.test(f) && !seen.has(f) && !f.endsWith(".d.ts"))
    problems.push(`${relative(SRC, f)}: nothing imports it (from main.tsx)\n    rule ADR-014: delete code that nothing uses`);
}

// ADR-016: the product's name, site and contact live in brand.ts, so a rename is one file (plus static assets).
// Only text a person can see counts: strings, templates and JSX text; comments may say the name.
rule("ADR-016", "use BRAND / SITE / SUPPORT_EMAIL from brand.ts",
  (rel, src) => {
    if (rel === "brand.ts" || !/\.tsx?$/.test(rel) || !/Plainsight|gaoyuan\.work/.test(src)) return [];
    const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const hits = [];
    const visit = (n) => {
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n)
        || ts.isTemplateTail(n) || ts.isJsxText(n)) && /Plainsight|gaoyuan\.work/.test(n.getText(sf)))
        hits.push(`line ${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1} writes the brand by hand`);
      ts.forEachChild(n, visit);
    };
    visit(sf);
    return hits;
  });

// ADR-021: easing curves are named in lib/motion.ts, so motion is tuned in one place.
rule("ADR-021", "use EASE_OUT (or its neighbours) from lib/motion.ts",
  (rel, src) => rel === "lib/motion.ts" || !/\.tsx?$/.test(rel) ? []
    : [...src.matchAll(/\[\s*0?\.\d+\s*,\s*[\d.]+\s*,\s*0?\.\d+\s*,\s*[\d.]+\s*\]/g)].map((m) => `hand-written easing curve ${m[0]}`));
// ADR-014, one level down: an export nothing else names is dead (shadcn primitives in ui/ keep their full API).
{
  const all = files.filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
  rule("ADR-014", "delete code that nothing uses",
    (rel, src) => rel.startsWith("components/ui/") || !/\.tsx?$/.test(rel) ? []
      : [...src.matchAll(/^export (?:async )?(?:function|const|let|class|type|interface|enum) ([A-Za-z_]\w*)/gm)]
        .filter((m) => (all.match(new RegExp(`\\b${m[1]}\\b`, "g")) || []).length === 1).map((m) => `exports ${m[1]}, which nothing uses`));
}
// The network is reached through api.ts (and auth.ts for passkeys, analytics.ts for its own endpoint), so every
// request carries the visitor's date and errors have one shape.
rule("network", "call the server through api.ts (getJson / postJson)",
  (rel, src) => ["api.ts", "auth.ts", "analytics.ts"].includes(rel) || !/\.tsx?$/.test(rel) ? []
    : /(?<![\w.])fetch\(/.test(src) ? ["calls fetch() directly"] : []);
// The map names every top-level module and every lib/ module (docs/architecture/map.md), as it does on the backend.
{
  const map = readFileSync(new URL("../../docs/architecture/map.md", import.meta.url), "utf8").split("## Frontend")[1] ?? "";
  rule("map", "name the module in docs/architecture/map.md (what it owns)",
    (rel) => /^(lib\/)?[\w-]+\.tsx?$/.test(rel) && !rel.endsWith(".d.ts") && !map.includes("`" + rel + "`") ? ["is not on the architecture map"] : []);
}
// ADR-024: index.css holds no rule for a class nothing renders (dead CSS hides what the design really is).
{
  const code = files.filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(f, "utf8")).join("\n");
  rule("ADR-024", "delete CSS for classes no component uses",
    (rel, src) => rel !== "index.css" ? [] : [...new Set([...src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\([^)]*\)|\d*\.\d+/g, "")
      .matchAll(/\.(-?[a-zA-Z_][\w-]*)(?![\w\\])/g)].map((m) => m[1]))]
      .filter((c) => !new RegExp(`(?<![\\w-])${c}(?![\\w-])`).test(code)).map((c) => `styles .${c}, which no component uses`));
}
// One way for a component to know its language: useLang() from i18n.ts.
rule("i18n", "use const { zh, L } = useLang()",
  (rel, src) => rel !== "i18n.ts" && /useAppLang\(\)\[0\] === "zh"/.test(src) ? ["works out the language by hand"] : []);
// ADR-025: UI colour comes from the tokens in index.css. A literal colour may appear only as a token's fallback
// (var(--x, #hex), themeColor("--x", "#hex")) or in the files below, whose colours are the thing itself, not UI.
{
  const OWN_COLOURS = {
    "components/fx/TiltCard.tsx": "bank-card finishes", "components/ShareCardDialog.tsx": "the share card is drawn on a canvas",
    "components/fx/celebrate.ts": "confetti", "components/fx/ProgressiveBlur.tsx": "an alpha mask, not a colour",
    "components/fx/Gauge.tsx": "the gauge's own defaults on its dark face", "components/MerchantLogo.tsx": "logo plates behind brand marks",
    "components/CreditHealth.tsx": "the engraved figure on the card face", "theme.ts": "the browser's own bar colour (needs a concrete value)",
    "components/BrandHeroCard.tsx": "each bank's own brand colour in the hero's account bar",
    "components/AskAurora.tsx": "the shader palette, uploaded to WebGL as numbers",
    "components/CardFace.tsx": "each card's issuer colour and the network marks",
  };
  rule("ADR-025", "use a token (var(--…)) for UI colour",
    (rel, src) => !/\.tsx?$/.test(rel) || OWN_COLOURS[rel] || rel.startsWith("components/ui/") ? [] : [...src
      .replace(/var\(--[\w-]+,\s*[^)]*\)/g, "").replace(/themeColor\("[^"]+",\s*"[^"]+"\)/g, "")
      .matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])|rgba?\([\d\s.,%]+\)/g)].map((m) => `writes the colour ${m[0]} by hand`));
}
// ADR-021 in CSS: one easing curve, --ease-out. A transition names it; only its definition (and the Ask shimmer's
// linear sweep) writes a cubic-bezier.
rule("ADR-021", "use var(--ease-out)",
  (rel, src) => rel !== "index.css" ? [] : src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n")
    .filter((l) => /cubic-bezier\(/.test(l) && !/^\s*--ease-out:/.test(l) && !/ask-shimmer/.test(l)).map((l) => `writes an easing curve by hand: ${l.trim().slice(0, 60)}`));
// State map: every key this app keeps in the browser is listed, with its owner, in docs/architecture/state.md.
{
  const map = readFileSync(new URL("../../docs/architecture/state.md", import.meta.url), "utf8");
  rule("state-map", "list the key, what it holds and its owner in docs/architecture/state.md",
    (rel, src) => [...new Set([...src.matchAll(/["'`](plainsight[.-][a-z0-9.-]+)["'`]/g)].map((m) => m[1]))]
      .filter((k) => !map.includes("`" + k + "`")).map((k) => `stores "${k}", which the state map doesn't list`));
}

if (problems.length) { console.error(`Architecture check failed (${problems.length}):\n` + problems.join("\n")); process.exit(1); }
console.log(`Architecture check passed (${files.length} files).`);
