/** Computed colours come back as rgb() for hex tokens and as oklch() for oklch tokens: read either as OKLCH. */
export type Lch = { l: number; c: number; h: number };
export function toOklch(css: string): Lch {
  const o = /oklch\(([\d.]+) ([\d.]+) ([\d.]+)/.exec(css);
  if (o) return { l: Number(o[1]), c: Number(o[2]), h: Number(o[3]) };
  const m = /rgba?\(([\d.]+),? ([\d.]+),? ([\d.]+)/.exec(css);
  if (!m) return { l: NaN, c: NaN, h: NaN };
  const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [lin(+m[1]), lin(+m[2]), lin(+m[3])];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
