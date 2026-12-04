import Tilt from "react-parallax-tilt";
import { cn } from "@/lib/utils";

/**
 * High-fidelity 3D-tilting issuer card faces with metallic textures, guilloché/radial depth,
 * authentic issuer emblems, EMV chip, contactless mark, and network logos.
 */
type Face = {
  bg: string;
  accent?: string;
  ink: "light" | "dark";
  metal?: boolean;
  frame?: "amex" | "sapphire" | "venture" | "bilt" | "gold";
};

const FACES: [RegExp, Face][] = [
  [/sapphire reserve/i, { bg: "linear-gradient(135deg, #16233b 0%, #0d1629 48%, #070d18 100%)", accent: "radial-gradient(circle at 78% 22%, rgba(92,158,255,0.34), transparent 55%)", ink: "light", metal: true, frame: "sapphire" }],
  [/sapphire/i, { bg: "linear-gradient(135deg, #1e57a8 0%, #143b77 52%, #0c234a 100%)", accent: "radial-gradient(circle at 80% 18%, rgba(120,190,255,0.38), transparent 52%)", ink: "light", metal: true, frame: "sapphire" }],
  [/freedom/i, { bg: "linear-gradient(135deg, #2b83e0 0%, #1956a8 58%, #0f366e 100%)", accent: "radial-gradient(circle at 20% 80%, rgba(147,210,255,0.32), transparent 52%)", ink: "light" }],
  [/amex.*gold|american express.*gold/i, { bg: "linear-gradient(135deg, #ecd08b 0%, #d4ae5a 48%, #b38934 100%)", accent: "radial-gradient(circle at 70% 25%, rgba(255,248,220,0.45), transparent 50%)", ink: "dark", metal: true, frame: "amex" }],
  [/amex.*platinum|platinum/i, { bg: "linear-gradient(135deg, #e7eaef 0%, #c8cfd8 52%, #9fa7b3 100%)", accent: "radial-gradient(circle at 75% 20%, rgba(255,255,255,0.6), transparent 55%)", ink: "dark", metal: true, frame: "amex" }],
  [/blue cash|amex|american express/i, { bg: "linear-gradient(135deg, #2f7de1 0%, #1b56b3 55%, #113a7d 100%)", accent: "radial-gradient(circle at 50% 45%, rgba(155,214,255,0.35), transparent 60%)", ink: "light", frame: "amex" }],
  [/venture x/i, { bg: "linear-gradient(135deg, #1f242e 0%, #11141a 55%, #07090c 100%)", accent: "radial-gradient(circle at 82% 20%, rgba(214,52,52,0.28), transparent 50%)", ink: "light", metal: true, frame: "venture" }],
  [/venture|quicksilver|savor/i, { bg: "linear-gradient(135deg, #3a4a62 0%, #202c3d 56%, #131b26 100%)", accent: "radial-gradient(circle at 80% 22%, rgba(232,72,72,0.26), transparent 50%)", ink: "light", frame: "venture" }],
  [/robinhood|gold/i, { bg: "linear-gradient(135deg, #f0d78c 0%, #cfa74a 52%, #9e7927 100%)", accent: "radial-gradient(circle at 30% 25%, rgba(255,252,235,0.5), transparent 55%)", ink: "dark", metal: true, frame: "gold" }],
  [/discover/i, { bg: "linear-gradient(135deg, #ff8f3f 0%, #ee601c 56%, #be3f0c 100%)", accent: "radial-gradient(circle at 76% 24%, rgba(255,220,170,0.35), transparent 52%)", ink: "light" }],
  [/southwest/i, { bg: "linear-gradient(135deg, #3254c4 0%, #1f3480 58%, #152157 100%)", accent: "radial-gradient(circle at 85% 80%, rgba(247,181,41,0.32), transparent 52%)", ink: "light" }],
  [/ihg/i, { bg: "linear-gradient(135deg, #2d3b4a 0%, #1a232e 58%, #0f151c 100%)", ink: "light", metal: true }],
  [/marriott|bonvoy/i, { bg: "linear-gradient(135deg, #7c2d3e 0%, #4d1925 56%, #2c0c14 100%)", ink: "light", metal: true }],
  [/citi/i, { bg: "linear-gradient(135deg, #1b6dc8 0%, #124d96 55%, #0c346b 100%)", accent: "radial-gradient(circle at 80% 18%, rgba(239,68,68,0.28), transparent 48%)", ink: "light" }],
  [/wells|active cash/i, { bg: "linear-gradient(135deg, #cc142f 0%, #960c22 55%, #660717 100%)", accent: "radial-gradient(circle at 75% 22%, rgba(255,204,77,0.34), transparent 50%)", ink: "light" }],
  [/bilt/i, { bg: "linear-gradient(135deg, #1e1e20 0%, #0e0e10 55%, #050506 100%)", accent: "radial-gradient(circle at 50% 0%, rgba(255,255,255,0.14), transparent 60%)", ink: "light", metal: true, frame: "bilt" }],
  [/td |rbc|bmo|scotiabank|cibc/i, { bg: "linear-gradient(135deg, #178a47 0%, #0f6132 56%, #093d20 100%)", ink: "light" }],
  [/secured|student/i, { bg: "linear-gradient(135deg, #3e705c 0%, #254a3b 58%, #152e24 100%)", ink: "light" }],
];

const FALLBACK: Face[] = [
  { bg: "linear-gradient(135deg, #3a4f73 0%, #1e2b45 100%)", ink: "light" },
  { bg: "linear-gradient(135deg, #5c4b80 0%, #2c2247 100%)", ink: "light" },
  { bg: "linear-gradient(135deg, #2a6360 0%, #143634 100%)", ink: "light" },
];

function faceFor(name: string, issuer: string): Face {
  const hit = FACES.find(([re]) => re.test(name) || re.test(issuer));
  if (hit) return hit[1];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return FALLBACK[Math.abs(h) % FALLBACK.length];
}

export function shortCardName(name: string, issuer: string) {
  const brand = issuer.replace(/\s*\(.*\)\s*/, "");
  return name.replace(/®|™/g, "").replace(new RegExp("^" + brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+", "i"), "")
    .replace(/\s+(credit\s+)?card$/i, "").trim() || name;
}

function Network({ network, light }: { network: string; light: boolean }) {
  const n = network.toLowerCase();
  if (n === "mastercard") return (
    <svg viewBox="0 0 38 24" className="h-3.5 w-6 sm:h-4 sm:w-7" aria-hidden="true">
      <circle cx="13" cy="12" r="9" fill="#eb001b" />
      <circle cx="25" cy="12" r="9" fill="#f79e1b" fillOpacity=".92" />
    </svg>
  );
  if (n === "amex" || n === "american express") return (
    <span className={cn("rounded-[3px] border px-1 py-0.5 text-[7px] font-extrabold tracking-[0.06em]", light ? "border-white/50 text-white" : "border-black/40 text-black")}>AMEX</span>
  );
  const word = n === "visa" ? "VISA" : n === "discover" ? "DISCOVER" : network.toUpperCase();
  return <span className={cn("font-extrabold tracking-tight", n === "visa" ? "text-[11px] italic sm:text-[13px]" : "text-[7px] tracking-wide sm:text-[8px]")}>{word}</span>;
}

export default function CardFace({ name, issuer, network, className }: { name: string; issuer: string; network: string; className?: string }) {
  const f = faceFor(name, issuer);
  const light = f.ink === "light";
  const issuerClean = issuer.replace(/\s*\(.*\)\s*/, "");
  return (
    <Tilt
      tiltMaxAngleX={12}
      tiltMaxAngleY={14}
      perspective={780}
      glareEnable
      glareMaxOpacity={f.metal ? 0.32 : 0.22}
      glareColor="#ffffff"
      glareBorderRadius="12px"
      scale={1.04}
      transitionSpeed={420}
      className={cn("w-full rounded-xl", className)}
    >
      <div
        aria-hidden="true"
        data-card-face
        className={cn(
          "card-face relative aspect-[1.586] w-full overflow-hidden rounded-xl shadow-[0_10px_24px_-12px_rgba(12,24,52,0.52)] ring-1",
          light ? "text-white ring-white/20" : "text-[#1a1917] ring-black/15",
        )}
        style={{ background: f.bg }}
      >
        {f.accent && <div className="pointer-events-none absolute inset-0" style={{ background: f.accent }} />}
        {/* Subtle brushed metal diagonal highlight */}
        <div
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{ background: "linear-gradient(122deg, transparent 20%, rgba(255,255,255,0.28) 46%, rgba(255,255,255,0.04) 55%, transparent 72%)" }}
        />
        {f.frame === "amex" && (
          <div className={cn("pointer-events-none absolute inset-[6%] rounded-[7px] border border-dashed opacity-30", light ? "border-white" : "border-black")} />
        )}
        <div className="relative flex h-full flex-col justify-between p-[8.5%]">
          <div className="flex items-center justify-between gap-1">
            <p className="truncate text-[8.5px] font-bold tracking-[0.04em] opacity-90 sm:text-[9.5px]">{issuerClean}</p>
            {/* Contactless wave */}
            <svg viewBox="0 0 18 18" className="h-3 w-3 shrink-0 opacity-65" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <path d="M5.5 11.5a4 4 0 0 0 0-5" />
              <path d="M8.5 13a6.8 6.8 0 0 0 0-8" />
              <path d="M11.5 14.5a9.6 9.6 0 0 0 0-11" />
            </svg>
          </div>

          {/* Realistic metallic EMV chip */}
          <svg viewBox="0 0 44 34" className="h-[19%] w-auto self-start drop-shadow-xs" aria-hidden="true">
            <defs>
              <linearGradient id="emv-g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={light ? "#f3e2b3" : "#e5cf94"} />
                <stop offset="50%" stopColor={light ? "#d8bc78" : "#c7a860"} />
                <stop offset="100%" stopColor={light ? "#b9974e" : "#a8873f"} />
              </linearGradient>
            </defs>
            <rect x="0.5" y="0.5" width="43" height="33" rx="6" fill="url(#emv-g)" stroke="rgba(0,0,0,0.28)" />
            <path d="M0.5 12h13m17 0h13M0.5 22h13m17 0h13M13.5 0.5v33m17-33v33M13.5 12h17v10h-17z" stroke="rgba(0,0,0,0.32)" strokeWidth="1" fill="none" />
          </svg>

          <div className="flex items-end justify-between gap-1.5">
            <p className="min-w-0 truncate text-[8.5px] font-semibold tracking-tight opacity-95 sm:text-[10px]">{shortCardName(name, issuer)}</p>
            <Network network={network} light={light} />
          </div>
        </div>
      </div>
    </Tilt>
  );
}
