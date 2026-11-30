import { money } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";

/** One visual language for money in versus money out, everywhere in the app.
 *
 *  The grammar, learned once:
 *  — two rows share one scale: money in on top in positive green, money out below in ink;
 *    lengths are proportional to the amounts, so the comparison is a length before it is a number.
 *  — a dashed notch on the longer bar marks exactly where the shorter one ends: the difference
 *    has a position before it is read.
 *  — figures sit right of their bars; the net reads last, signed.
 *
 *  Everything else (compact inline strip, stat surfaces) adapts, but the bars, colours
 *  and notch never change. Money is integer cents; this component only renders. */

type Props = {
  inCents: number;
  outCents: number;
  currency: string;
  /** Inline strip for tight headers (DayRibbon) — smaller bars. */
  compact?: boolean;
  /** Hide figures and the net line (surfaces that show their own numbers). */
  bare?: boolean;
  className?: string;
};

export function flowCompareA11y(inCents: number, outCents: number, currency: string, zh: boolean): string {
  const net = inCents - outCents;
  if (zh) {
    return "进账 " + money(inCents, currency) + "，支出 " + money(outCents, currency) + "，净" + (net < 0 ? "流出" : "流入") + " " + money(Math.abs(net), currency);
  }
  return money(inCents, currency) + " in, " + money(outCents, currency) + " out, net " + (net < 0 ? "outflow" : "inflow") + " " + money(Math.abs(net), currency);
}

export default function FlowCompare({ inCents, outCents, currency, compact = false, bare = false, className }: Props) {
  const { zh } = useLang();
  if (!(inCents > 0) && !(outCents > 0)) return null;
  const net = inCents - outCents;
  const scale = Math.max(inCents, outCents, 1);
  const inPct = inCents > 0 ? Math.max(2, (inCents / scale) * 100) : 0;
  const outPct = outCents > 0 ? Math.max(2, (outCents / scale) * 100) : 0;
  // The notch: on the longer bar, at the exact share where the shorter one ends.
  const notchPct = (Math.min(inCents, outCents) / scale) * 100;
  const h = compact ? "h-[5px]" : "h-2";
  const barW = compact ? "w-24" : "w-28 sm:w-36";
  const figs = compact ? "text-[11px]" : "text-[12.5px]";
  const rows = [
    { key: "in" as const, pct: inPct, cents: inCents },
    { key: "out" as const, pct: outPct, cents: outCents },
  ];
  return (
    <div className={cn("flow-compare flex flex-col gap-1", className)} role="img" aria-label={flowCompareA11y(inCents, outCents, currency, zh)} data-testid="flow-compare">
      {rows.map((r) => {
        if (r.cents <= 0) return null;
        const isIn = r.key === "in";
        const longer = isIn ? inCents >= outCents : outCents >= inCents;
        return (
          <div key={r.key} className="flex items-center gap-2">
            <span className={cn("shrink-0 text-right text-muted-foreground", compact ? "w-6 text-[11px]" : "w-8 text-xs")}>
              {isIn ? (zh ? "入" : "in") : zh ? "出" : "out"}
            </span>
            <span className={cn("relative block overflow-hidden rounded-full bg-foreground/8", h, barW)} aria-hidden="true">
              <span
                className={cn("absolute inset-y-0 left-0 rounded-full", isIn ? "bg-[var(--positive)]" : "bg-foreground/70")}
                style={{ width: r.pct + "%" }}
              />
              {longer && notchPct > 0.5 && notchPct < 99 && (
                <span
                  className={cn("absolute inset-y-0 border-l-2 border-dashed", isIn ? "border-[var(--positive)]" : "border-foreground/60")}
                  style={{ left: notchPct + "%" }}
                />
              )}
            </span>
            {!bare && (
              <span className={cn("tnum font-medium", figs, isIn && "text-positive")}>
                {isIn ? "+" : "−"}{money(r.cents, currency, true)}
              </span>
            )}
          </div>
        );
      })}
      {!bare && (
        <div className="flex items-center gap-2">
          <span className={cn("shrink-0 text-right text-muted-foreground", compact ? "w-6 text-[11px]" : "w-8 text-xs")}>{zh ? "净" : "net"}</span>
          <span className={cn("tnum font-semibold", compact ? "text-[11px]" : "text-sm", net > 0 ? "text-positive" : net < 0 ? "text-foreground" : "text-muted-foreground")}>
            {net === 0 ? (zh ? "进出相抵" : "breaks even") : <>{net > 0 ? "+" : "−"}{money(Math.abs(net), currency, true)}</>}
          </span>
        </div>
      )}
    </div>
  );
}

/** One row of the pair at the shared scale — for grid cells (monthly stats) that keep their own figures.
 *  The length is proportional to max(in, out) across the pair, so the two cells read as one comparison. */
export function FlowTick({ side, inCents, outCents }: { side: "in" | "out"; inCents: number; outCents: number }) {
  const cents = side === "in" ? inCents : outCents;
  const scale = Math.max(inCents, outCents, 1);
  if (!(cents > 0) || !(scale > 0)) return null;
  const pct = Math.max(2, (cents / scale) * 100);
  return (
    <span className="mt-1 block h-[5px] w-full max-w-28 overflow-hidden rounded-full bg-foreground/8" aria-hidden="true">
      <span
        className={side === "in" ? "block h-full rounded-full bg-[var(--positive)]" : "block h-full rounded-full bg-foreground/70"}
        style={{ width: pct + "%" }}
      />
    </span>
  );
}
