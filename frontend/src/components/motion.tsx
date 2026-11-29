import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Stripe's hover arrow: a chevron whose shaft draws in and steps right when its link or button is hovered. */
export function HoverArrow({ className }: { className?: string }) {
  return (
    <svg className={cn("hover-arrow size-2.5", className)} viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <path className="ha-line" d="M0 5h7" />
      <path className="ha-tip" d="M1 1l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * A money figure that counts up into place, like Stripe's live GDP counter.
 * Screen readers always get the final value; intermediate frames are decorative.
 */
/* View switches remount every figure, and a ref dies with the component — so the roll-from-zero replayed
   on every tab hop and rapid switching read as constant flicker. The last settled value is kept per-string
   at module level instead: a remount with the same value simply appears at it, while a genuinely changed
   figure still animates from where the person last saw it. */
const settledValues = new Map<string, number>();

export function Odometer({ value, instant = false, className }: { value: string; instant?: boolean; className?: string }) {
  const [shown, setShown] = useState(value);
  const last = useRef<number | null>(settledValues.get(value) ?? null);
  useEffect(() => {
    const parsed = value.match(/^([^0-9+\-−]*)([+\-−]?)([\d,]+(?:\.\d+)?)(.*)$/);
    if (!parsed || reduced()) { setShown(value); return; }
    const [, prefix, sign, number, suffix] = parsed;
    const target = Number(number.replace(/,/g, "")) * (sign === "-" || sign === "−" ? -1 : 1);
    const decimals = number.includes(".") ? number.split(".")[1].length : 0;
    const format = (n: number) => prefix + (n < 0 ? "−" : sign === "+" ? "+" : "") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
    if (instant) { setShown(value); last.current = target; settledValues.set(value, target); return; }
    if (last.current === null && settledValues.has(value)) { setShown(value); last.current = target; return; }
    const from = last.current ?? 0;
    if (from === target) { setShown(value); settledValues.set(value, target); return; }
    let raf = 0;
    const start = performance.now(), ms = 760;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms), eased = 1 - Math.pow(1 - k, 4);
      const v = from + (target - from) * eased;
      setShown(format(v));
      if (k < 1) raf = requestAnimationFrame(step); else { setShown(value); last.current = target; settledValues.set(value, target); }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, instant]);
  return <span className={cn("tnum", className)} aria-label={value} role="text"><span aria-hidden="true">{shown}</span></span>;
}

/** Plaid-style reveal: children rise 16px and fade in the first time they scroll into view. */
export function Reveal({ children, delay = 0, className, as: Tag = "div" }: { children: React.ReactNode; delay?: number; className?: string; as?: "div" | "section" | "li" }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced() || !("IntersectionObserver" in window)) { el.classList.add("is-in"); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add("is-in"); io.disconnect(); } }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref as React.Ref<never>} className={cn("reveal", className)} style={{ ["--reveal-delay" as string]: `${delay}ms` }}>{children}</Tag>;
}
