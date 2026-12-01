# Scene engine / motion lab

A scroll-driven shader theater for Plainsight. One WebGL2 fullscreen triangle, one fragment
program, three procedural acts. No video, no frame sequence, no network requests.

## What the reference file actually does

`The Last Boring Slide` (5,039,647 bytes) is **not** a frame-sequence video. It is a bundled
three.js presentation that renders every slide procedurally.

| Fact | Evidence |
| --- | --- |
| Single HTML, two `<script>` blocks | 3,049-byte head; 3,565,651-byte asset block; 1,470,946-byte three.js + app bundle |
| 14 inline JPEGs | 2,387,317 raw bytes → 3,183,116 base64 chars (63% of the file). One 1,007,198-byte earth texture + 13 thumbnails |
| 4 inline WOFF2 fonts | 141,376 bytes |
| 13 scenes, 10 transitions | `scenes:[...13 ids]`, `transitions:{fade, portal-in, portal-out, fold, wash, flaps, slam, daybreak, line, tear}` |
| No video pipeline | no `<video>`, no WebCodecs, no `ImageDecoder`; the 10 `requestVideoFrameCallback` hits all sit inside three.js's `VideoTexture` class |
| No scroll timeline | no `scroll` listener; navigation is click, arrow keys, swipe, hash |
| Real-time shaders | each scene's `create(gfx)` builds fullscreen passes and render targets; transitions are fragment shaders over two targets |
| Adaptive resolution | DPR capped at 2, total pixels capped at 2560×1600, quality ladder `[1, .84, .7, .58]` driven by smoothed frame time |
| Expensive cold start | pre-renders every scene and every beat (`warmAll`) before `window.ready`; measured 18.7 s headed / 29.3 s software on this Mac |
| No reduced-motion path | `prefers-reduced-motion` does not appear in the file |

So the "cinematic" feel is shader work, timing and pre-warmed render targets — not decoded frames.
That is the path worth copying, and the path this engine takes.

## Why not a frame sequence

A 4-second sequence at 30 fps is 120 frames. Measured on this project's own artwork:

| Frame size | WebP q60 | 120 frames | JPEG q70 | 120 frames |
| --- | --- | --- | --- | --- |
| 960×540 | 18,408 B | 2.21 MB | 72,987 B | 8.76 MB |
| 1280×720 | 22,252 B | 2.67 MB | 102,986 B | 12.36 MB |

At 60 fps the same 4 seconds doubles to 5.3 MB (WebP 720p), over the 3 MB page budget before
any JS, fonts, or product images. Decoded memory is worse: 1280×720×4 = 3.69 MB per frame, so a
modest 24-frame look-ahead is ~88 MB. The shader version is 36.5 KB total and allocates one
drawing buffer (2.4 MP max), so it is the budget-viable route.

## API

```tsx
import { Scene, type ScenePanel } from "@/components/scene/Scene";

const panels: ScenePanel[] = [
  { id: "in", eyebrow: "01 · Money in", title: "Income arrives in waves.", body: "…" },
  { id: "out", eyebrow: "02 · Money out", title: "Every dollar gets a job.", body: "…" },
  { id: "left", eyebrow: "03 · What remains", title: "The gap is the truth.", body: "…" },
];

<Scene panels={panels} label="How money moves" onActiveChange={(i) => {}} />
```

`Scene` renders a sticky 100svh stage plus one 100svh text panel per item, so all copy is in
normal document flow and readable without motion. The stage poster is an inline SVG data URI:
it paints before the canvas, carries LCP, and becomes the permanent frame for reduced motion,
save-data, ≤2 GB memory, ≤2 cores, WebGL2 failure, or context loss. The live canvas starts
after idle, pauses offscreen or in a hidden tab, and steps down its drawing buffer (never below
56%) when frame time stays above 21 ms.

Props: `panels` (2–3), `label`, `className`, `style`, `showRail`, `onActiveChange`,
`onProgress`, `onStats`.

The framework-free core is `createTheater({ canvas, sceneCount, maxPixels, maxDpr, onStats,
onUnavailable })`; it returns `setProgress`, `start`, `pause`, `resume`, `resize`, `stats`,
`sample`, `dispose`.

## Standalone demo

`frontend/public/motion-lab.html` — 36.5 KB, one inline script, zero network requests.

```bash
node src/components/scene/build-demo.mjs   # regenerates it from demo.js + demo.css + demo.html
```

Query flags: `?stats=1`, `?static=1`, `?dpr=1`, `?lang=zh`.

## Measured

Apple M4 Max, Chromium 1243, ANGLE Metal, 120 Hz display:

| Case | Buffer | FPS | Frame time |
| --- | --- | --- | --- |
| 1440×900 @1x | 1440×900 (1.30 MP) | 120.0 | 8.2 ms |
| 1440×900 @2x | 1960×1225 (2.40 MP, DPR capped) | 119.6 | 8.2 ms |
| 390×844 @3x | 780×1688 (1.32 MP, DPR capped at 2) | 119.7 | 8.4 ms |

- Cold start: LCP 96–168 ms, shader live 265–302 ms, 13.7 KB gzipped transfer (37,366 B decoded).
- React `Scene` chunk: 25.5 KB minified / 9.3 KB gzip (React external), dev preview LCP 584 ms.
- Software Chromium (SwiftShader, headless): 42–60 fps at 1440×900 after stepping to 86% scale.
  Useful as a worst case, not as the headline number.
- 8/8 Playwright tests: shader pixels, scroll acts, mobile overflow, reduced motion, low-end
  fallback, bilingual static mode, production-bundle exclusion, size/request budget.

## Limits

- Not wired into a product page. The visual direction is frozen and `Welcome.tsx` is owned by
  design, so the only React integration is the development-only `/motion-lab-preview` route in
  `main.tsx`. Production replaces `import.meta.env.DEV` with false; the build emits no scene
  chunk (checked by the e2e suite). This import is also what satisfies ADR-014's "every file is
  reachable from main.tsx" rule.
- Three acts are fixed in the shader. Adding a fourth narrative beat is a shader change, not a
  data change. A frame-sequence layer was deliberately not shipped: at the measured WebP sizes
  it cannot hold the 3 MB page budget with a 4-second 60 fps sequence.
- The demo is a motion study, not the final Plainsight visual language.
- Tested in Chromium on macOS only. Safari/WebKit and real low-end phones are not measured;
  the reduced-motion and forced low-CPU paths are covered.
- `prefers-reduced-motion` is checked at mount and on change. There is no user-facing toggle.
