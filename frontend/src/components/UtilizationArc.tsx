import { money } from "@/format";
import { cn } from "@/lib/utils";
import { EASE_OUT } from "@/lib/motion";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect } from "react";

/**
 * Credit utilization, drawn as the story it actually is: one number is only the aggregate — what a score
 * weighs is also how the load is spread across cards. The arc shows the aggregate against the three bands
 * a score cares about (the band tints are the data palette doing its one job: meaning, not decoration),
 * and beneath it each card's own bar. Everything here renders the server's cents; nothing computes.
 */

const R = 84, CX = 100, CY = 100, LEN = Math.PI * R;
const pt = (f: number, r = R) => { const a = Math.PI * (1 - f); return [CX + r * Math.cos(a), CY - r * Math.sin(a)] as const; };
const arc = (a: number, b: number) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`; };

const BANDS: { to: number; color: string }[] = [
  { to: 0.1, color: "var(--positive)" },
  { to: 0.3, color: "var(--chart-4)" },
  { to: 1.0001, color: "var(--warning)" },
];

function bandColor(u: number) {
  return (BANDS.find((b) => u < b.to) ?? BANDS[2]).color;
}

export function UtilizationArc({ value }: { value: number }) {
  const reduce = useReducedMotion();
  const v = Math.max(0, Math.min(1, value));
  const color = bandColor(v);
  const p = useMotionValue(reduce ? v : 0);
  useEffect(() => {
    if (reduce) { p.set(v); return; }
    const a = animate(p, v, { duration: 1.4, ease: EASE_OUT, delay: 0.2 });
    return () => a.stop();
  }, [v, reduce, p]);
  const offset = useTransform(p, (f) => LEN * (1 - Math.max(f, 0.008)));
  const kx = useTransform(p, (f) => pt(f)[0]);
  const ky = useTransform(p, (f) => pt(f)[1]);
  const pctMv = useTransform(p, (f) => `${Math.round(f * 100)}%`);
  return (
    <div className="relative" data-testid="utilization-arc">
      <svg viewBox="0 0 200 112" className="w-full overflow-visible" aria-hidden="true">
        <defs>
          {/* the track fades across the three bands, quietly stating where the lines are */}
          <linearGradient id="util-track" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--positive)" stopOpacity="0.28" />
            <stop offset="10%" stopColor="var(--positive)" stopOpacity="0.28" />
            <stop offset="10.5%" stopColor="var(--chart-4)" stopOpacity="0.3" />
            <stop offset="30%" stopColor="var(--chart-4)" stopOpacity="0.3" />
            <stop offset="30.5%" stopColor="var(--warning)" stopOpacity="0.3" />
            <stop offset="100%" stopColor="var(--warning)" stopOpacity="0.3" />
          </linearGradient>
        </defs>
        <path d={arc(0, 1)} stroke="url(#util-track)" strokeWidth={12} strokeLinecap="round" fill="none" />
        <motion.path d={arc(0, 1)} stroke={color} strokeWidth={12} strokeLinecap="round" fill="none" strokeDasharray={LEN} style={{ strokeDashoffset: offset }} />
        {/* the 10% and 30% lines, the boundaries a score cares about */}
        {[0.1, 0.3].map((m) => { const [x1, y1] = pt(m, R + 10), [x2, y2] = pt(m, R + 17); return <line key={m} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeOpacity={0.5} strokeWidth="1.5" strokeLinecap="round" />; })}
        {!reduce && <motion.circle r="6.5" fill="var(--background)" stroke={color} strokeWidth="3" cx={kx} cy={ky} style={{ filter: `drop-shadow(0 1px 3px ${color}55)` }} />}
      </svg>
      <div className="absolute inset-x-0 bottom-1 text-center">
        <motion.p className="figure text-[56px] leading-none" data-testid="credit-utilization">{reduce ? `${Math.round(v * 100)}%` : pctMv}</motion.p>
      </div>
    </div>
  );
}

/** Each card's own load: aggregate numbers hide the one card pinned at 90%, and a score sees it anyway. */
export function PerCardBars({ cards, cur, zh }: {
  cards: { id: string; name: string; mask?: string | null; balance_cents: number; limit_cents: number | null; utilization: number | null }[];
  cur: string; zh: boolean;
}) {
  const rows = cards.filter((c) => c.limit_cents && c.utilization !== null).sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0));
  if (!rows.length) return null;
  return (
    <ul className="space-y-2.5" data-testid="per-card-utilization">
      {rows.map((c) => {
        const u = c.utilization!;
        return (
          <li key={c.id}>
            <div className="flex items-baseline justify-between gap-3 text-[12px]">
              <span className="min-w-0 truncate text-muted-foreground">
                {c.name}{c.mask ? <span className="tnum"> ·· {c.mask}</span> : ""}
              </span>
              <span className="tnum shrink-0 text-muted-foreground">
                {money(c.balance_cents, cur)} <span className="opacity-60">/ {money(c.limit_cents!, cur)}</span>
                <span className={cn("ml-1.5 font-medium", u >= 0.3 ? "text-foreground" : "text-muted-foreground")}>{Math.round(u * 100)}%</span>
              </span>
            </div>
            <div className="mt-1 h-[5px] overflow-hidden rounded-full bg-muted">
              <motion.div className="h-full rounded-full" style={{ backgroundColor: bandColor(u) }}
                initial={{ width: 0 }} animate={{ width: `${Math.min(100, u * 100)}%` }} transition={{ duration: 1, ease: EASE_OUT, delay: 0.3 }} />
            </div>
          </li>
        );
      })}
      <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
        {zh ? "信用分不只看总额——任何一张卡单独用得太满，一样会被看见。" : "A score sees more than the total — any single card pinned near its limit counts against you too."}
      </p>
    </ul>
  );
}
