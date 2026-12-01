import { useState } from "react";
import {
  siAircanada, siAirbnb, siAmericanexpress, siApple, siAtandt, siAutozone, siBankofamerica, siCashapp, siChase, siDelta, siDoordash, siDropbox,
  siExpedia, siFigma, siGithub, siGoogle, siHbomax, siIkea, siInstacart, siLyft, siMcdonalds, siNetflix, siNotion, siPaypal, siRobinhood, siShell,
  siSpotify, siStarbucks, siSteam, siStripe, siTacobell, siTarget, siUber, siUbereats, siUnitedairlines, siVenmo, siVerizon, siWellsfargo, siWise,
  siYoutube, type SimpleIcon,
} from "simple-icons";
import { pretty } from "@/format";
import { cn } from "@/lib/utils";

// Well-known brands get a crisp SVG glyph (Simple Icons, CC0) on a circle in the brand's colour.
const BRANDS: Record<string, SimpleIcon> = {
  "aircanada.com": siAircanada, "airbnb.com": siAirbnb, "americanexpress.com": siAmericanexpress, "apple.com": siApple, "att.com": siAtandt,
  "autozone.com": siAutozone, "bankofamerica.com": siBankofamerica, "cash.app": siCashapp, "chase.com": siChase, "delta.com": siDelta,
  "doordash.com": siDoordash, "dropbox.com": siDropbox, "expedia.com": siExpedia, "figma.com": siFigma, "github.com": siGithub, "google.com": siGoogle,
  "max.com": siHbomax, "ikea.com": siIkea, "instacart.com": siInstacart, "lyft.com": siLyft, "mcdonalds.com": siMcdonalds, "netflix.com": siNetflix,
  "notion.so": siNotion, "paypal.com": siPaypal, "robinhood.com": siRobinhood, "shell.com": siShell, "spotify.com": siSpotify, "starbucks.com": siStarbucks,
  "steampowered.com": siSteam, "stripe.com": siStripe, "tacobell.com": siTacobell, "target.com": siTarget, "uber.com": siUber, "ubereats.com": siUbereats,
  "united.com": siUnitedairlines, "venmo.com": siVenmo, "verizon.com": siVerizon, "wellsfargo.com": siWellsfargo, "wise.com": siWise, "youtube.com": siYoutube,
};

const SIZES = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-12 text-base", xl: "size-14 text-lg" } as const;
type Size = keyof typeof SIZES;

const luminance = (hex: string) => {
  const n = parseInt(hex, 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

/** How a favicon should sit in a circle, decided once per image from its pixels. */
type Fit = { bg: string; scale: number };
const FITS = new Map<string, Fit>();
function analyse(img: HTMLImageElement): Fit {
  const n = 48, c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const plain: Fit = { bg: "#ffffff", scale: 0.62 };
  if (!ctx) return plain;
  try {
    ctx.drawImage(img, 0, 0, n, n);
    const data = ctx.getImageData(0, 0, n, n).data;
    const at = (x: number, y: number) => { const i = (y * n + x) * 4; return [data[i], data[i + 1], data[i + 2], data[i + 3]]; };
    let opaque = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 200) opaque++;
    const coverage = opaque / (n * n);
    const rgb = (p: number[]) => `rgb(${p[0]},${p[1]},${p[2]})`;
    const corners = [at(1, 1), at(n - 2, 1), at(1, n - 2), at(n - 2, n - 2)];
    const alike = (ps: number[][]) => ps.every((p) => p[3] > 230 && Math.abs(p[0] - ps[0][0]) + Math.abs(p[1] - ps[0][1]) + Math.abs(p[2] - ps[0][2]) < 40);
    if (coverage > 0.97 && alike(corners)) {
      // Full-bleed square: extend its own background; give a white background room so the mark can breathe.
      const white = corners[0][0] > 235 && corners[0][1] > 235 && corners[0][2] > 235;
      return { bg: rgb(corners[0]), scale: white ? 0.74 : 0.92 };
    }
    // A rounded-square app icon: nearly all opaque, with one colour along its edges a little way in.
    const k = Math.round(n * 0.12), edges = [at(n >> 1, k), at(k, n >> 1), at(n - 1 - k, n >> 1), at(n >> 1, n - 1 - k)];
    if (coverage > 0.8 && alike(edges)) return { bg: rgb(edges[0]), scale: 1.22 };
    return plain; // a bare glyph on transparency
  } catch {
    return plain; // a cross-origin image we cannot read
  }
}

function domainOf(logo?: string | null) {
  const m = logo?.match(/\/api\/logo\/([^/?#]+)/);
  return m?.[1] ?? null;
}

/** A merchant's or bank's mark in a circle: brand glyph, a fitted favicon, or a soft monogram. */
export default function MerchantLogo({ name, logo, size = "md", className }: { name: string; logo?: string | null; size?: Size; className?: string }) {
  const dark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  const [fit, setFit] = useState<Fit | null>(() => (logo ? FITS.get(logo) ?? null : null));
  const [bad, setBad] = useState(false);
  const box = cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full", SIZES[size], className);
  const clean = pretty(name).replace(/[^A-Za-z]/g, "");
  const hue = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 360;
  const initial = (clean[0] || "?").toUpperCase();
  const brand = BRANDS[domainOf(logo) ?? ""];
  if (brand) {
    const dark = luminance(brand.hex) > 0.72;
    return (
      <span className={box} style={{ background: `#${brand.hex}` }} aria-hidden="true">
        <svg viewBox="0 0 24 24" className="size-[52%]" fill={dark ? "#0a2540" : "#ffffff"}><path d={brand.path} /></svg>
      </span>
    );
  }
  if (logo && !bad) {
    return (
      <span className={cn(box, "font-semibold ring-1 ring-inset ring-black/[0.06]")} style={{ background: fit?.bg ?? (dark ? `hsl(${hue} 32% 22%)` : `hsl(${hue} 60% 94%)`), color: dark ? `hsl(${hue} 45% 82%)` : `hsl(${hue} 45% 32%)` }} aria-hidden="true">
        {/* The monogram is a placeholder: once the favicon is fitted, a letter underneath it shows through its edges. */}
        {!fit && initial}
        <img src={logo} alt="" loading="lazy" crossOrigin={logo.startsWith("/") ? undefined : "anonymous"}
          className={cn("absolute object-contain transition-opacity duration-300", fit ? "opacity-100" : "opacity-0")}
          style={{ width: `${(fit?.scale ?? 0.62) * 100}%`, height: `${(fit?.scale ?? 0.62) * 100}%` }}
          onLoad={(e) => { const f = FITS.get(logo) ?? analyse(e.currentTarget); FITS.set(logo, f); setFit(f); }}
          onError={() => setBad(true)} />
      </span>
    );
  }
  return (
    <span className={cn(box, "font-semibold")} style={{ background: dark ? `hsl(${hue} 32% 22%)` : `hsl(${hue} 60% 94%)`, color: dark ? `hsl(${hue} 45% 82%)` : `hsl(${hue} 45% 32%)` }} aria-hidden="true">
      {initial}
    </span>
  );
}
