import { money } from "@/format";
import { cn } from "@/lib/utils";
import { EASE_OUT } from "@/lib/motion";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect } from "react";

/**
 * Credit utilization, drawn as the story it actually is: one number is only the aggregate — what a score
 * weighs is also how the load is spread across cards. The arc shows the aggregate against the bands a score
 * cares about, and beneath it each card's own bar. Everything here renders the server's cents; nothing computes.
 *
 * Severity semantics (visual engagement audit §7): the gauge reads neutral → amber → red, escalating.
 * Utilization under 30% is ink — normal doesn't need a reward, abnormal needs to be seen. Green never
 * appears here; it belongs to money coming in.
 */

const R = 80, CX = 100, CY = 96, W = 10;
const pt = (f: number, r = R) => { const a = Math.PI * (1 - f); return [CX + r * Math.cos(a), CY - r * Math.sin(a)] as const; };
const arc = (a: number, b: number) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`; };
// The track is the four bands themselves, cut apart where a score's lines fall, so no separate tick marks are needed.
const BANDS = [[0, 0.1], [0.1, 0.3], [0.3, 0.5], [0.5, 1]] as const;
const GAP = 0.006; // half the cut between two bands, as a fraction of the half circle

export type UtilTier = "best" | "fine" | "high" | "severe";
/** The bands a credit score cares about: best under 10%, fine under 30%, weighing 30–50%, severe over 50%. */
export function utilTier(u: number): UtilTier {
  if (u < 0.1) return "best";
  if (u < 0.3) return "fine";
  if (u < 0.5) return "high";
  return "severe";
}
export const TIER_COLOR: Record<UtilTier, string> = {
  best: "var(--foreground)",
  fine: "var(--foreground)",
  high: "var(--warning)",
  severe: "var(--negative)",
};
const TRACK: Record<UtilTier, string> = {
  best: "color-mix(in oklab, var(--foreground) 9%, transparent)",
  fine: "color-mix(in oklab, var(--foreground) 9%, transparent)",
  high: "color-mix(in oklab, var(--warning) 22%, transparent)",
  severe: "color-mix(in oklab, var(--negative) 20%, transparent)",
};

/**
 * One gauge: the bands as a cut track and the used share as one stroke over it, in the colour of the band it ends in.
 * The figure sits inside the bowl of the arc; what to pay to reach the target is a line of text under it, and the
 * target itself is a notch cut through the fill.
 */
export function UtilizationArc({ value, targetPct, targetLabel }: { value: number; targetPct?: number; targetLabel?: string }) {
  const reduce = useReducedMotion();
  const v = Math.max(0, Math.min(1, value));
  const tier = utilTier(v);
  const color = TIER_COLOR[tier];
  const p = useMotionValue(reduce ? v : 0);
  useEffect(() => {
    if (reduce) { p.set(v); return; }
    const a = animate(p, v, { duration: 1.2, ease: EASE_OUT, delay: 0.15 });
    return () => a.stop();
  }, [v, reduce, p]);
  const offset = useTransform(p, (f) => 1 - f);
  const showTarget = targetPct !== undefined && targetPct > 0 && targetPct < v && !!targetLabel;
  const [n1x, n1y] = showTarget ? pt(targetPct!, R - W / 2 - 1) : [0, 0];
  const [n2x, n2y] = showTarget ? pt(targetPct!, R + W / 2 + 1) : [0, 0];
  return (
    <div data-testid="utilization-arc" data-tier={tier}>
      <div className="relative">
        <svg viewBox="0 -6 200 108" className="w-full overflow-visible" aria-hidden="true">
          {BANDS.map(([a, b]) => <path key={a} d={arc(a === 0 ? 0 : a + GAP, b === 1 ? 1 : b - GAP)} stroke={TRACK[utilTier((a + b) / 2)]} strokeWidth={W} fill="none" />)}
          {/* the used share, one continuous stroke over the cuts */}
          <motion.path d={arc(0, 1)} stroke={color} strokeWidth={W} fill="none" pathLength={1} strokeDasharray="1 1" style={{ strokeDashoffset: offset }} />
          {/* where to aim: a notch cut through the fill at the target line */}
          {showTarget && <line data-testid="util-target-dot" x1={n1x} y1={n1y} x2={n2x} y2={n2y} stroke="var(--card)" strokeWidth={2} />}
        </svg>
        <p className="figure absolute inset-x-0 bottom-0 text-center text-[52px] leading-[0.8]" data-testid="credit-utilization">{Math.round(value * 100)}%</p>
      </div>
      {showTarget && (
        <p className="mt-4 text-center text-[13px] text-muted-foreground" data-testid="util-target-label">{targetLabel}</p>
      )}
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
        const tier = utilTier(u);
        return (
          <li key={c.id} data-severity={tier}>
            <div className="flex items-baseline justify-between gap-3 text-[12px]">
              <span className="min-w-0 truncate text-foreground/80">
                {c.name}{c.mask ? <span className="tnum text-muted-foreground"> ·· {c.mask}</span> : ""}
              </span>
              <span className="tnum shrink-0 text-muted-foreground">
                {money(c.balance_cents, cur)} <span className="opacity-60">/ {money(c.limit_cents!, cur)}</span>
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <motion.div className="h-full rounded-full" style={{ backgroundColor: TIER_COLOR[tier] }}
                  initial={{ width: 0 }} animate={{ width: `${Math.min(100, u * 100)}%` }} transition={{ duration: 1, ease: EASE_OUT, delay: 0.3 }} />
              </div>
              <span className={cn("tnum w-10 shrink-0 text-right text-[12px] font-medium", tier === "severe" ? "text-negative" : u >= 0.3 ? "text-foreground" : "text-muted-foreground")}>{Math.round(u * 100)}%</span>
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
