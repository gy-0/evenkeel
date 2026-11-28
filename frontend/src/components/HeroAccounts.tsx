import { EASE_OUT } from "@/lib/motion";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import MerchantLogo from "./MerchantLogo";
import { dollars, exact, safeToSpend } from "./FreeTools";
import type { Copy } from "@/copy";
import { cn } from "@/lib/utils";

/**
 * The landing hero's product visual: the one number, and the ledger behind it.
 * A clearly labelled example (not a live account), computed by the same safeToSpend() the calculator uses,
 * so the page can never show a breakdown that doesn't add up.
 */
export const HERO_EXAMPLE = { cashCents: 1_780_436, billsCents: 266_820, essentialsCents: 335_200, cushionMonths: 2, taxRatePct: 25, incomeSinceCents: 2_920_000, days: 5 };
const BANKS: [string, string][] = [["Chase", "chase.com"], ["Ally", "ally.com"], ["American Express", "americanexpress.com"], ["Fidelity", "fidelity.com"]];

/** Eases a number from wherever it is to the target. */
function useTween(target: number, ms: number) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      const x = Math.round(a + (target - a) * e);
      from.current = x; setV(x);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export default function HeroSafeCard({ c, className }: { c: Copy["card"]; className?: string }) {
  const x = HERO_EXAMPLE;
  const r = safeToSpend(x);
  const deductions: { label: string; cents: number; dot: string; bar: string }[] = [
    { label: c.bills, cents: x.billsCents, dot: "bg-foreground/50", bar: "bg-[color-mix(in_oklch,var(--foreground)_45%,var(--card))]" },
    { label: c.tax, cents: r.taxCents, dot: "bg-foreground/30", bar: "bg-[color-mix(in_oklch,var(--foreground)_25%,var(--card))]" },
    { label: c.cushion, cents: r.cushionCents, dot: "bg-foreground/15", bar: "bg-[color-mix(in_oklch,var(--foreground)_12%,var(--card))]" },
  ];
  const reduced = useReducedMotion();
  // The ledger plays once, when the card first scrolls into view: the headline starts at the cash total
  // and steps down as each set-aside lands. Until then nothing on the card states the ending.
  const [stage, setStage] = useState(reduced ? deductions.length : 0);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reduced || !host.current) return;
    if (!("IntersectionObserver" in window)) { setStage(deductions.length); return; }
    let ids: number[] = [];
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      ids = deductions.map((_, k) => window.setTimeout(() => setStage(k + 1), 500 + k * 650));
    }, { threshold: 0.35 });
    io.observe(host.current);
    return () => { io.disconnect(); ids.forEach(window.clearTimeout); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);
  const running = x.cashCents - deductions.slice(0, stage).reduce((s, d) => s + d.cents, 0);
  const shown = useTween(running, 520);
  const done = stage === deductions.length;
  const pct = (cents: number) => `${(cents / x.cashCents) * 100}%`;
  return (
    <div ref={host} className={cn("relative w-full", className)} aria-label={`${c.label}: ${dollars(r.safeCents)}`}>
      <div className="overflow-hidden rounded-[24px] bg-card/95 shadow-[0_0_0_1px_oklch(0.2_0.006_70/0.07),0_2px_4px_oklch(0.2_0.006_70/0.04),0_32px_64px_-24px_oklch(0.2_0.006_70/0.28)] backdrop-blur-xl">
        <div className="px-6 pb-5 pt-5 sm:px-7">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-2"><span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-positive/50 motion-reduce:hidden" /><span className="relative size-2 rounded-full bg-positive" /></span>{c.today}</span>
            <span className="rounded-full bg-muted px-2 py-0.5 font-medium">{c.example}</span>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">{c.label}</p>
          <p className="figure mt-1.5 text-[64px] text-foreground sm:text-[72px]" data-testid="hero-safe" data-cents={r.safeCents}>
            <span className="sr-only">{dollars(r.safeCents)}</span>
            <span aria-hidden="true">{dollars(shown)}</span>
          </p>
          <motion.p initial={false} animate={{ opacity: done ? 1 : 0 }} transition={{ duration: 0.4 }} className="mt-2 h-5 text-sm text-muted-foreground">{done ? c.perDay(dollars(r.perDayCents), x.days) : " "}</motion.p>

          {/* Where the cash goes: the set-asides fill in from the right, leaving what's safe in ink. */}
          <div className="mt-5 flex h-2 overflow-hidden rounded-full" aria-hidden="true">
            <span className="flex-1 bg-foreground" />
            {deductions.map((d, k) => (
              <motion.span key={d.label} className={cn("h-full border-l-2 border-card", d.bar)} initial={false}
                animate={{ width: k < stage ? pct(d.cents) : "0%" }} transition={{ duration: 0.6, ease: EASE_OUT }} />
            ))}
          </div>
        </div>

        <dl className="border-t border-border bg-muted/40 px-6 py-3.5 text-sm sm:px-7">
          <div className="flex items-center gap-3 py-1.5">
            <div className="flex w-[62px] -space-x-1.5">{BANKS.map(([n, d]) => <MerchantLogo key={d} name={n} logo={`/api/logo/${d}`} size="sm" className="size-5 ring-2 ring-card" />)}</div>
            <dt className="flex-1 text-muted-foreground">{c.cash(BANKS.length)}</dt>
            <dd className="tnum font-medium">{exact(x.cashCents)}</dd>
          </div>
          {deductions.map((d, k) => (
            <motion.div key={d.label} className="flex items-center gap-3 py-1.5" initial={false}
              animate={{ opacity: k < stage ? 1 : 0.45 }} transition={{ duration: 0.35 }}>
              <span className="flex w-[62px] justify-center"><span className={cn("size-2 rounded-full", d.dot)} /></span>
              <dt className="flex-1 text-muted-foreground">{d.label}</dt>
              <motion.dd className="tnum font-medium text-muted-foreground" initial={false}
                animate={{ opacity: k < stage ? 1 : 0, filter: k < stage ? "blur(0px)" : "blur(4px)" }} transition={{ duration: 0.3 }}>− {exact(d.cents)}</motion.dd>
            </motion.div>
          ))}
          <motion.div className="mt-1.5 flex items-center gap-3 border-t border-border pt-2.5" initial={false}
            animate={{ opacity: done ? 1 : 0.25 }}>
            <span className="flex w-[62px] justify-center"><span className="size-2 rounded-full bg-foreground" /></span>
            <dt className="flex-1 font-medium text-foreground">{c.total}</dt>
            <motion.dd className="tnum font-semibold text-foreground" initial={false}
              animate={{ opacity: done ? 1 : 0, filter: done ? "blur(0px)" : "blur(4px)", scale: done ? 1 : 0.96 }}
              transition={{ duration: 0.45, ease: EASE_OUT }}>{exact(r.safeCents)}</motion.dd>
          </motion.div>
        </dl>
        <p className="border-t border-border px-6 py-3 text-xs text-muted-foreground sm:px-7">{c.foot}</p>
      </div>
    </div>
  );
}
