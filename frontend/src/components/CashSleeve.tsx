import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { SafeToSpend } from "@/api";
import { EASE_OUT } from "@/lib/motion";
import { money } from "@/format";
import { cn } from "@/lib/utils";
import { payer } from "./Today";

/**
 * The cash sleeve: today's cash is one strip of banknotes and three translucent ink sleeves slide on
 * from the right — bills first, then taxes, then the cushion. What a sleeve covers is no longer yours;
 * the bare right end that keeps the data colour is the safe-to-spend number itself. The audit called
 * for the causal chain the old four-seat split bar hid: "cash is spoken for, the remainder is yours".
 *
 * The whole arc runs 1.8s: each sleeve slides for 1.2s, staggered 300ms, so the last sleeve settles at
 * exactly 1.8s. The big figure counts down on this same clock (see useSleeveProgress), so the visitor
 * watches "$X cash becomes $Y safe" once, in one glance. prefers-reduced-motion shows the settled strip.
 */

export const SLEEVE_SLIDE_MS = 1200;
export const SLEEVE_STAGGER_MS = 300;

type Cover = { key: "bills" | "tax" | "cushion"; cents: number; color: string; label: string; why: string };

const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

/** Covers due by the safe math, in sleeve order: bills, then taxes, then the cushion. Empty segments never render. */
export function sleeveCovers(s: SafeToSpend, zh: boolean): Cover[] {
  const bills = s.bills ?? [];
  const biggest = [...bills].sort((a, b) => b.cents - a.cents)[0];
  const who = biggest ? payer(biggest.merchant) : "";
  const billWhy = !bills.length
    ? (zh ? "按过去的规律预计" : "from their past rhythm")
    : bills.length === 1
      ? who
      : (zh ? `${who}，另 ${bills.length - 1} 笔` : `${who} + ${bills.length - 1} more`);
  const covers: Cover[] = [];
  if (s.bills_cents > 0) covers.push({ key: "bills", cents: s.bills_cents, color: "bg-foreground/45",
    label: zh ? "账单" : "Bills", why: billWhy });
  if (s.tax_cents > 0) covers.push({ key: "tax", cents: s.tax_cents, color: "bg-foreground/25",
    label: zh ? "税" : "Taxes", why: zh ? `收入的 ${s.tax_rate_pct}%` : `${s.tax_rate_pct}% of income` });
  if (s.cushion_cents > 0) covers.push({ key: "cushion", cents: s.cushion_cents, color: "bg-foreground/12",
    label: zh ? "安全垫" : "Cushion", why: zh ? `${s.cushion_months} 个月必需开支` : `${s.cushion_months} ${s.cushion_months === 1 ? "month" : "months"} of essentials` });
  return covers;
}

/** Total milliseconds of the sleeve arc for n covers. */
export function sleeveTotalMs(coverCount: number): number {
  return coverCount === 0 ? 0 : SLEEVE_SLIDE_MS + SLEEVE_STAGGER_MS * (coverCount - 1);
}

/**
 * How much of the cash is still bare at time t (0..1), driven by the same clock the sleeves animate on:
 * each sleeve deducts its share as it slides in, eased like the slide itself. The safe figure counts
 * down from cash to safe on this curve, so the number and the strip never disagree mid-animation.
 */
export function sleeveProgressAt(s: SafeToSpend, covers: Cover[], t: number, reduce: boolean): number {
  const cash = Math.max(1, s.cash_cents);
  if (reduce || covers.length === 0) return Math.max(0, s.cents) / cash;
  let deducted = 0;
  covers.forEach((c, i) => {
    const start = i * SLEEVE_STAGGER_MS;
    const k = Math.min(1, Math.max(0, (t - start) / SLEEVE_SLIDE_MS));
    deducted += c.cents * easeOutCubic(k);
  });
  return Math.max(0, cash - deducted) / cash;
}

/**
 * The countdown clock for the sleeve arc. Returns the fraction of cash still bare right now (1 = nothing
 * deducted yet) and whether the arc is still running. With reduced motion it settles instantly.
 */
export function useSleeveProgress(s: SafeToSpend, covers: Cover[], active = true): { progress: number; running: boolean } {
  const reduce = useReducedMotion() ?? false;
  const total = sleeveTotalMs(covers.length);
  const [now, setNow] = useState(0);
  const key = covers.map((c) => c.key + ":" + c.cents).join("|") + ":" + s.cash_cents;
  useEffect(() => {
    if (!active) { setNow(0); return; }
    if (reduce || total === 0) { setNow(total); return; }
    setNow(0);
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const elapsed = t - start;
      setNow(elapsed);
      if (elapsed < total + 60) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reduce, total, active]);
  const progress = sleeveProgressAt(s, covers, reduce ? total : now, reduce);
  return { progress, running: !reduce && total > 0 && now < total };
}

/** Pixels under which a sleeve is too narrow to carry its amount; the legend picks the amount up instead. */
const MIN_AMOUNT_PX = 56;

export function CashSleeve({ s, cur, zh, onOpen, active = true }: { s: SafeToSpend; cur: string; zh: boolean; onOpen: () => void; active?: boolean }) {
  const reduce = useReducedMotion() ?? false;
  const covers = useMemo(() => sleeveCovers(s, zh), [s, zh]);
  const cash = Math.max(1, s.cash_cents);
  const strip = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const el = strip.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const w = el.clientWidth;
      const next: Record<string, boolean> = {};
      covers.forEach((c) => { next[c.key] = (c.cents / cash) * w < MIN_AMOUNT_PX; });
      setNarrow((prev) => (covers.every((c) => prev[c.key] === next[c.key]) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [covers, cash]);
  const safeCents = Math.max(0, s.cents);
  const safeShare = Math.max(0, Math.min(1, safeCents / cash));
  const leftEdges = useMemo(() => {
    let acc = 0;
    return covers.map((c) => { const left = acc; acc += c.cents / cash; return left; });
  }, [covers, cash]);
  return (
    <div>
      <p className="mb-2.5 text-xs font-medium text-muted-foreground">
        {zh ? `现在的现金 ${money(s.cash_cents, cur)}，袖套盖住的已另有安排` : `Your ${money(s.cash_cents, cur)} cash — what a sleeve covers is spoken for`}
      </p>
      <div ref={strip} role="group" aria-label={zh ? "现金怎么分" : "How the cash splits"}
        data-testid="cash-sleeve" className="relative h-14 overflow-hidden rounded-2xl bg-[var(--chart-1)]/12 ring-1 ring-[var(--chart-1)]/45">
        {/* the bare end: the only part still wearing the data colour, outlined so the eye lands on it first */}
        {safeShare > 0 && (
          <div aria-hidden="true" className="absolute inset-y-0 rounded-r-2xl bg-[var(--chart-1)]/20 ring-1 ring-inset ring-[var(--chart-1)]/70"
            style={{ left: `${(1 - safeShare) * 100}%`, width: `${safeShare * 100}%` }} data-testid="cash-sleeve-safe" />
        )}
        {(reduce || active) && covers.map((c, i) => (
          <motion.button key={c.key} type="button" onClick={onOpen} data-cover={c.key}
            aria-label={zh ? `${c.label} ${money(c.cents, cur)}，已预留——查看怎么算的` : `${c.label} ${money(c.cents, cur)}, set aside — see how it's worked out`}
            className={cn("absolute inset-y-0 border-r-2 border-background/80 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", c.color)}
            style={{ left: `${leftEdges[i] * 100}%`, width: `${(c.cents / cash) * 100}%`, transformOrigin: "100% 50%" }}
            initial={reduce ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: SLEEVE_SLIDE_MS / 1000, ease: EASE_OUT, delay: reduce ? 0 : (i * SLEEVE_STAGGER_MS) / 1000 }}>
            <motion.span aria-hidden="true"
              className={cn("tnum pointer-events-none absolute inset-0 flex items-center justify-center whitespace-nowrap px-1 font-semibold text-foreground",
                narrow[c.key] ? "hidden" : "text-xs sm:text-sm")}
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, delay: reduce ? 0 : (i * SLEEVE_STAGGER_MS + SLEEVE_SLIDE_MS * 0.55) / 1000 }}>
              {money(c.cents, cur)}
            </motion.span>
          </motion.button>
        ))}
      </div>
      <ul className="mt-3 grid gap-x-4 gap-y-2.5 sm:grid-cols-3">
        {covers.map((c) => (
          <li key={c.key} className="min-w-0" data-legend={c.key}>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn("size-2 shrink-0 rounded-[3px]", c.color)} aria-hidden="true" />{c.label}
              {narrow[c.key] && <span className="tnum font-semibold text-foreground">{money(c.cents, cur)}</span>}
            </span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground" title={c.why}>{c.why}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
