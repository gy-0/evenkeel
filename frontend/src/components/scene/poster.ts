/**
 * Still frames for the shader theater.
 *
 * These are hand-written SVGs, not screenshots: no request, no decode, no layout
 * shift. They paint immediately as the stage poster and stay as the reduced-motion
 * / low-end / no-WebGL fallback.
 *
 * Colours are generated from numeric channels rather than design tokens because the
 * poster is an illustration that travels inside an SVG data URI, where app CSS
 * variables cannot reach. The React stage itself uses --ps-* tokens.
 */

type Rgb = readonly [number, number, number];

const C = {
  bg: [7, 11, 10],
  ink: [238, 244, 240],
  deep: [23, 59, 47],
  night: [10, 21, 18],
  mint: [99, 224, 174],
  mintLight: [122, 240, 194],
  mintPale: [168, 244, 211],
  green: [79, 215, 163],
  greenDeep: [63, 174, 130],
  greenDark: [47, 143, 107],
  cyan: [92, 201, 216],
  amber: [242, 192, 106],
  amberDeep: [240, 178, 92],
  orange: [232, 157, 73],
  peach: [240, 154, 92],
  lime: [217, 231, 168],
  warmWhite: [217, 255, 240],
  paleMint: [141, 243, 200],
  floor: [11, 25, 21],
} satisfies Record<string, Rgb>;

const rgb = (c: Rgb) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

function frame(index: number, inner: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" role="presentation">
<defs>
  <radialGradient id="sky${index}" cx="50%" cy="72%" r="78%">
    <stop offset="0" stop-color="${rgb(C.deep)}"/>
    <stop offset="0.52" stop-color="${rgb(C.night)}"/>
    <stop offset="1" stop-color="${rgb(C.bg)}"/>
  </radialGradient>
  <filter id="soft${index}" x="-30%" y="-30%" width="160%" height="160%">
    <feGaussianBlur stdDeviation="16"/>
  </filter>
  <filter id="mist${index}" x="-40%" y="-40%" width="180%" height="180%">
    <feGaussianBlur stdDeviation="46"/>
  </filter>
</defs>
<rect width="1600" height="900" fill="url(#sky${index})"/>
${inner}
</svg>`;
}

function inflow(): string {
  const streams: Array<{ x: number; c: Rgb; w: number }> = [
    { x: 170, c: C.green, w: 2.2 },
    { x: 380, c: C.mint, w: 2.6 },
    { x: 590, c: C.mintLight, w: 3.0 },
    { x: 800, c: C.mintPale, w: 3.4 },
    { x: 1010, c: C.amber, w: 3.0 },
    { x: 1220, c: C.amberDeep, w: 2.6 },
    { x: 1430, c: C.orange, w: 2.2 },
  ];
  return `
<g opacity="0.20" stroke="${rgb(C.mintLight)}" stroke-width="1">
${Array.from({ length: 13 }, (_, i) => `<path d="M0 ${110 + i * 62}H1600"/>`).join("")}
</g>
<g filter="url(#mist0)" opacity="0.60">
${streams
  .map(
    (s, i) =>
      `<path d="M${s.x} -40 C ${s.x + (i - 3) * 18} 220, ${800 + (i - 3) * 26} 420, 800 700" fill="none" stroke="${rgb(s.c)}" stroke-width="${s.w * 7}" opacity="0.32"/>`,
  )
  .join("")}
</g>
<g opacity="0.92">
${streams
  .map(
    (s, i) =>
      `<path d="M${s.x} -40 C ${s.x + (i - 3) * 18} 220, ${800 + (i - 3) * 26} 420, 800 700" fill="none" stroke="${rgb(s.c)}" stroke-width="${s.w}" opacity="${0.32 + i * 0.035}"/>`,
  )
  .join("")}
</g>
<ellipse cx="800" cy="710" rx="300" ry="88" fill="${rgb(C.greenDeep)}" opacity="0.30" filter="url(#mist0)"/>
<ellipse cx="800" cy="704" rx="120" ry="30" fill="${rgb(C.mintPale)}" opacity="0.28" filter="url(#soft0)"/>
<path d="M0 706H1600" stroke="${rgb(C.paleMint)}" stroke-width="1.4" opacity="0.28"/>
<g fill="${rgb(C.warmWhite)}" opacity="0.55">
${streams.map((_, i) => `<circle cx="${800 + (i - 3) * 24}" cy="${520 + i * 26}" r="${2.2 + (i % 3)}"/>`).join("")}
</g>
<text x="96" y="824" fill="${rgb(C.ink)}" opacity="0.34" font-family="ui-sans-serif, system-ui" font-size="20" letter-spacing="4">MONEY IN</text>`;
}

function outflow(): string {
  const wedges: Array<{ a: number; c: Rgb; o: number }> = [
    { a: -58, c: C.mint, o: 0.34 },
    { a: -29, c: C.cyan, o: 0.30 },
    { a: 0, c: C.lime, o: 0.30 },
    { a: 29, c: C.amber, o: 0.32 },
    { a: 58, c: C.peach, o: 0.30 },
  ];
  return `
<g transform="translate(800 760)" opacity="0.95">
${wedges
  .map(
    (w) => `<g transform="rotate(${w.a})" opacity="${w.o}">
    <path d="M0 0 L-120 -760 L120 -760 Z" fill="${rgb(w.c)}" opacity="0.22" filter="url(#mist0)"/>
    <path d="M-34 0 L-78 -720 L78 -720 L34 0 Z" fill="${rgb(w.c)}" opacity="0.26"/>
    <path d="M-2 0 L-4 -700" stroke="${rgb(w.c)}" stroke-width="3"/>
  </g>`,
  )
  .join("")}
</g>
<g opacity="0.35" fill="none" stroke="${rgb(C.paleMint)}">
${[210, 300, 390, 480].map((r) => `<circle cx="800" cy="760" r="${r}" opacity="${0.5 - r / 1200}"/>`).join("")}
</g>
<ellipse cx="800" cy="760" rx="210" ry="54" fill="${rgb(C.mint)}" opacity="0.30" filter="url(#mist0)"/>
<ellipse cx="800" cy="754" rx="76" ry="18" fill="${rgb(C.warmWhite)}" opacity="0.44" filter="url(#soft0)"/>
<g fill="${rgb(C.ink)}" opacity="0.20" font-family="ui-sans-serif, system-ui" font-size="17">
  <text x="118" y="772">RENT</text><text x="360" y="648">FOOD</text><text x="740" y="596">TRANSPORT</text><text x="1110" y="648">CARD</text><text x="1320" y="772">SAVE</text>
</g>
<text x="96" y="824" fill="${rgb(C.ink)}" opacity="0.34" font-family="ui-sans-serif, system-ui" font-size="20" letter-spacing="4">MONEY OUT</text>`;
}

function residual(): string {
  return `
<g opacity="0.44">
${Array.from({ length: 8 }, (_, i) => {
  const y = 244 + i * 58;
  const c = i > 5 ? C.amberDeep : C.mint;
  return `<path d="M0 ${y} C 360 ${y - 18}, 1160 ${y + 20}, 1600 ${y - 8}" fill="none" stroke="${rgb(c)}" stroke-width="${i === 3 ? 2.6 : 1.4}" opacity="${0.18 + i * 0.055}"/>`;
}).join("")}
</g>
<path d="M0 706 C 360 688, 1160 724, 1600 700 L1600 900 L0 900 Z" fill="${rgb(C.floor)}" opacity="0.88"/>
<g opacity="0.8">
  <path d="M0 560H1600" stroke="${rgb(C.amber)}" stroke-width="2.2" opacity="0.55"/>
  <path d="M0 548H1600" stroke="${rgb(C.amber)}" stroke-width="16" opacity="0.12" filter="url(#soft0)"/>
</g>
<g opacity="0.55" stroke="${rgb(C.mintLight)}" stroke-width="1">
${Array.from({ length: 9 }, (_, i) => `<path d="M${96 + i * 56} 706 l-34 96" opacity="0.30"/>`).join("")}
</g>
<rect x="0" y="600" width="1600" height="106" fill="${rgb(C.greenDark)}" opacity="0.10"/>
<text x="96" y="824" fill="${rgb(C.ink)}" opacity="0.34" font-family="ui-sans-serif, system-ui" font-size="20" letter-spacing="4">WHAT REMAINS</text>`;
}

const FRAMES = [inflow, outflow, residual];

/** A self-contained still for act `index` (0-based, wraps). */
export function posterSvg(index: number): string {
  const i = ((index % FRAMES.length) + FRAMES.length) % FRAMES.length;
  return frame(i, FRAMES[i]());
}

export function posterUrl(index: number): string {
  return `url("data:image/svg+xml,${encodeURIComponent(posterSvg(index))}")`;
}
