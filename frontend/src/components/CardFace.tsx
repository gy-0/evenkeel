import { cn } from "@/lib/utils";

/**
 * A card's face, drawn rather than photographed: the issuer's colour, an EMV chip, the card's short name and its
 * network. Real issuer art comes with the affiliate agreements; until then this reads as the card at a glance
 * without borrowing anyone's artwork.
 */
type Face = { from: string; to: string; ink: "light" | "dark" };

const FACES: [RegExp, Face][] = [
  [/sapphire reserve/i, { from: "#1b2433", to: "#0b1019", ink: "light" }],
  [/sapphire/i, { from: "#1f4f8f", to: "#0f2a52", ink: "light" }],
  [/venture x/i, { from: "#2a2d33", to: "#111316", ink: "light" }],
  [/venture|quicksilver|savor/i, { from: "#3b4a5c", to: "#1c2633", ink: "light" }],
  [/robinhood|gold/i, { from: "#e6c879", to: "#b08c3e", ink: "dark" }],
  [/discover/i, { from: "#ff8a3d", to: "#e2551c", ink: "light" }],
  [/southwest/i, { from: "#304cb2", to: "#1a2a6c", ink: "light" }],
  [/ihg/i, { from: "#2f3a45", to: "#151b21", ink: "light" }],
  [/marriott|bonvoy/i, { from: "#7a2e3a", to: "#3f141c", ink: "light" }],
  [/citi/i, { from: "#e9edf2", to: "#c3ccd6", ink: "dark" }],
  [/amex|american express|platinum/i, { from: "#d6d9de", to: "#a9aeb6", ink: "dark" }],
  [/freedom/i, { from: "#2f80d1", to: "#1b4f8a", ink: "light" }],
  [/wells|active cash/i, { from: "#c8102e", to: "#7d0a1d", ink: "light" }],
  [/bilt/i, { from: "#1a1a1a", to: "#000000", ink: "light" }],
  [/secured|student/i, { from: "#4b6b5c", to: "#243a30", ink: "light" }],
];
const FALLBACK: Face[] = [
  { from: "#3d4a63", to: "#1d2536", ink: "light" },
  { from: "#5b4b74", to: "#2c2340", ink: "light" },
  { from: "#2f5d5a", to: "#16302e", ink: "light" },
];

function faceFor(name: string, issuer: string): Face {
  const hit = FACES.find(([re]) => re.test(name) || re.test(issuer));
  if (hit) return hit[1];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return FALLBACK[Math.abs(h) % FALLBACK.length];
}

/** "Capital One Venture Rewards Credit Card" → "Venture Rewards": the issuer prints itself, the suffix is noise. */
export function shortCardName(name: string, issuer: string) {
  const brand = issuer.replace(/\s*\(.*\)\s*/, "");
  return name.replace(/®|™/g, "").replace(new RegExp("^" + brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+", "i"), "")
    .replace(/\s+(credit\s+)?card$/i, "").trim() || name;
}

function Network({ network }: { network: string }) {
  const n = network.toLowerCase();
  if (n === "mastercard") return (
    <svg viewBox="0 0 38 24" className="h-3.5 w-6 sm:h-4 sm:w-7" aria-hidden="true"><circle cx="13" cy="12" r="9" fill="#eb001b" /><circle cx="25" cy="12" r="9" fill="#f79e1b" fillOpacity=".9" /></svg>
  );
  const word = n === "visa" ? "VISA" : n === "discover" ? "DISCOVER" : n === "amex" ? "AMEX" : network.toUpperCase();
  return <span className={cn("font-bold tracking-tight", n === "visa" ? "text-[11px] italic sm:text-[13px]" : "text-[7px] tracking-wide sm:text-[8px]")}>{word}</span>;
}

export default function CardFace({ name, issuer, network, className }: { name: string; issuer: string; network: string; className?: string }) {
  const f = faceFor(name, issuer);
  const light = f.ink === "light";
  return (
    <div aria-hidden="true" data-card-face
      className={cn("card-face relative aspect-[1.586] w-full overflow-hidden rounded-lg", light ? "text-white" : "text-[#1c1b19]", className)}
      style={{ background: `linear-gradient(135deg, ${f.from}, ${f.to})` }}>
      <div className="relative flex h-full flex-col justify-between p-[7%]">
        <p className="truncate text-[9px] font-semibold opacity-90 sm:text-[10px]">{issuer.replace(/\s*\(.*\)\s*/, "")}</p>
        <svg viewBox="0 0 44 34" className="h-[16%] w-auto self-start" aria-hidden="true">
          <rect x="0.5" y="0.5" width="43" height="33" rx="6" fill={light ? "#d9c58f" : "#cbb27a"} stroke="rgba(0,0,0,0.25)" />
          <path d="M0.5 12h13m17 0h13M0.5 22h13m17 0h13M13.5 0.5v33m17-33v33M13.5 12h17v10h-17z" stroke="rgba(0,0,0,0.3)" strokeWidth="1" fill="none" />
        </svg>
        <div className="flex items-end justify-between gap-2">
          <p className="min-w-0 truncate text-[8.5px] font-medium opacity-95 sm:text-[10px]">{shortCardName(name, issuer)}</p>
          <Network network={network} />
        </div>
      </div>
    </div>
  );
}
